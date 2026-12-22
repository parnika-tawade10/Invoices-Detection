import os, io, re, json, base64, hashlib, secrets, uuid
import jwt
from datetime import datetime, timedelta, timezone
from pathlib import Path
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, Depends, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, JSON
from sqlalchemy.orm import declarative_base, sessionmaker

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")
engine = create_engine(os.getenv("DATABASE_URL") or f"sqlite:///{ROOT}/invoice.db")
DB, Base = sessionmaker(engine), declarative_base()
UPLOADS = ROOT / "uploads"; UPLOADS.mkdir(exist_ok=True)

class Row(Base):  # kind: invoice | po | audit
    __tablename__ = "records"
    id = Column(Integer, primary_key=True)
    kind = Column(String(10), index=True)
    data = Column(JSON)
Base.metadata.create_all(engine)

def hashed(p): return hashlib.pbkdf2_hmac("sha256", p.encode(), b"invoice-ai", 100000).hex()
SECRET = os.getenv("JWT_SECRET") or secrets.token_hex(32)
ROLES = ("Admin", "Finance", "Approver")
app = FastAPI(title="Nexora AI")

def find_user(db, name):
    return next((r for r in db.query(Row).filter_by(kind="user") if r.data["name"] == name), None)

with DB.begin() as db:  # demo accounts
    for role in ROLES:
        n = role.lower()
        if not find_user(db, n):
            db.add(Row(kind="user", data={"name": n, "role": role, "password": hashed(os.getenv(role.upper() + "_PASSWORD", n + "123"))}))

def token_for(name, role):
    t = jwt.encode({"sub": name, "exp": datetime.now(timezone.utc) + timedelta(hours=8)}, SECRET, "HS256")
    return {"token": t, "name": name, "role": role}

def user(authorization: str = Header("")):
    try: name = jwt.decode(authorization.removeprefix("Bearer "), SECRET, algorithms=["HS256"])["sub"]
    except jwt.PyJWTError: raise HTTPException(401, "Please log in again")
    with DB() as db:
        r = find_user(db, name)
        if not r: raise HTTPException(401, "Please log in again")
        return {"name": name, "role": r.data["role"]}

def log(db, u, action):
    db.add(Row(kind="audit", data={"user": u["name"], "action": action, "time": datetime.now().isoformat(" ", "seconds")}))

def rows(db, kind):
    return [{**r.data, "id": r.id} for r in db.query(Row).filter_by(kind=kind).order_by(Row.id.desc())]

class Login(BaseModel):
    username: str
    password: str

@app.post("/api/register")
def register(b: Login):
    name = b.username.strip().lower()
    if len(name) < 3 or len(b.password) < 6: raise HTTPException(400, "Username needs 3+ characters, password 6+")
    with DB.begin() as db:
        if find_user(db, name): raise HTTPException(409, "That account already exists")
        db.add(Row(kind="user", data={"name": name, "role": "Finance", "password": hashed(b.password)}))
        log(db, {"name": name}, "Created account")
    return token_for(name, "Finance")

@app.post("/api/login")
def login(b: Login):
    with DB() as db:
        r = find_user(db, b.username.strip().lower())
        if not r or not secrets.compare_digest(r.data["password"], hashed(b.password)):
            raise HTTPException(401, "Wrong username or password")
        return token_for(r.data["name"], r.data["role"])

class Role(BaseModel):
    role: str

@app.post("/api/users/{uid}/role")
def set_role(uid: int, b: Role, u=Depends(user)):
    if u["role"] != "Admin": raise HTTPException(403, "Only Admin can change roles")
    if b.role not in ROLES: raise HTTPException(400, "Unknown role")
    with DB.begin() as db:
        r = db.query(Row).filter_by(id=uid, kind="user").first()
        if not r: raise HTTPException(404, "User not found")
        if r.data["name"] == u["name"]: raise HTTPException(400, "You cannot change your own role")
        r.data = {**r.data, "role": b.role}
        log(db, u, f"Made {r.data['name']} {b.role}")
    return b

PROMPT = """Read this invoice. Reply with JSON only, keys: vendor, invoice_no, date (YYYY-MM-DD),
due_date (YYYY-MM-DD), po_number, subtotal (number), gst (number), total (number),
currency (ISO 4217 code), category, items (list of strings like "5 x Laptop"), summary (one sentence). Use null if missing."""

def num(v):
    try: return float(str(v).replace(",", ""))
    except ValueError: return 0.0

def regex_extract(text):
    def find(p):
        m = re.search(p, text, re.I | re.M)
        return m.group(1).strip() if m else None
    money = r"[^\d\n]*([\d,]+\.?\d*)\s*$"
    return {"vendor": find(r"^\s*(?:vendor|from|seller)\s*:\s*(.+)$") or (text.strip().splitlines() or [None])[0],
            "invoice_no": find(r"invoice\s*(?:no|number|#)\.?\s*[:#]?\s*([\w/-]+)"),
            "date": find(r"date\s*:\s*([\w/ -]+?)\s*$"),
            "due_date": find(r"due\s*date\s*:\s*([\w/ -]+?)\s*$"),
            "po_number": find(r"\b(PO-[\w-]+)"),
            "subtotal": find(r"^\s*(?:sub\s*total|subtotal)\b" + money),
            "gst": find(r"^\s*(?:gst|igst)\b(?:\s*\(.*?\)|\s*@?\s*\d+%)?" + money),
            "total": find(r"^\s*(?:grand total|total amount|total)\b" + money),
            "currency": find(r"^\s*currency\s*:\s*([A-Z]{3})\s*$"),
            "items": re.findall(r"^\s*item\s*:\s*(.+?)\s*$", text, re.I | re.M), "category": "Unclassified", "summary": "Read without AI. Check the fields."}

def extract(content, mime):
    key = os.getenv("GEMINI_API_KEY")
    if key:  # Gemini does OCR + classification on PDFs and images
        model = os.getenv("GEMINI_MODEL", "gemini-flash-latest")
        r = httpx.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": key}, timeout=90,
            json={"contents": [{"parts": [{"text": PROMPT}, {"inline_data": {"mime_type": mime, "data": base64.b64encode(content).decode()}}]}],
                  "generationConfig": {"responseMimeType": "application/json"}})
        r.raise_for_status()
        return json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    if mime == "application/pdf":
        from pypdf import PdfReader
        text = "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(content)).pages)
    else:
        import pytesseract
        from PIL import Image
        text = pytesseract.image_to_string(Image.open(io.BytesIO(content)))
    if not text.strip(): raise ValueError("No text found. Add a Gemini key to read scans.")
    return regex_extract(text)

def check(d, old, pos):
    flags = []
    if not all(d.get(k) for k in ("vendor", "invoice_no", "total")): flags.append("Required fields missing")
    same = lambda a, b: str(a or "").strip().lower() == str(b or "").strip().lower()
    if any(same(o["vendor"], d["vendor"]) and same(o["invoice_no"], d["invoice_no"]) for o in old):
        flags.append("Duplicate invoice")
    past = [o["total"] for o in old if same(o["vendor"], d["vendor"])]
    if past and d["total"] > 2 * sum(past) / len(past): flags.append("Unusual amount for this vendor")
    po = next((p for p in pos if same(p["po_number"], d.get("po_number"))), None)
    if not po: flags.append("No matching purchase order")
    else:
        if not same(po["vendor"], d["vendor"]): flags.append("Vendor differs from purchase order")
        if abs(po["amount"] - d["total"]) > 1: flags.append(f"Total differs from PO amount {po['amount']}")
    return flags

TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}

@app.get("/api/invoices/{iid}/file")
def invoice_file(iid: int, u=Depends(user)):
    with DB() as db:
        r = db.query(Row).filter_by(id=iid, kind="invoice").first()
        if not r: raise HTTPException(404, "Invoice not found")
        name = r.data.get("file")
    if not name: raise HTTPException(404, "No uploaded document for this invoice")
    path = (UPLOADS / Path(name).name).resolve()
    if path.parent != UPLOADS.resolve() or not path.is_file():
        raise HTTPException(404, "Invoice document not found")
    return FileResponse(path, media_type=TYPES.get(path.suffix.lower(), "application/octet-stream"),
                        headers={"Content-Disposition": f'inline; filename="{path.name}"',
                                 "X-Content-Type-Options": "nosniff"})

@app.post("/api/invoices")
def upload(file: UploadFile, u=Depends(user)):
    ext = Path(file.filename or "").suffix.lower()
    content = file.file.read(10_000_001)
    if ext not in TYPES or len(content) > 10_000_000: raise HTTPException(400, "Upload a PDF, PNG or JPG under 10 MB")
    try: d = extract(content, TYPES[ext])
    except Exception as e: raise HTTPException(422, f"Could not read invoice: {e}")
    d["total"], d["gst"] = num(d.get("total")), num(d.get("gst"))
    if d.get("subtotal") is not None: d["subtotal"] = num(d["subtotal"])
    stored = uuid.uuid4().hex + ext
    (UPLOADS / stored).write_bytes(content)
    with DB.begin() as db:
        d.update(flags=check(d, rows(db, "invoice"), rows(db, "po")), status="Pending review", file=stored,
                 extraction_method="Gemini AI" if os.getenv("GEMINI_API_KEY") else "Local text/OCR")
        db.add(Row(kind="invoice", data=d))
        log(db, u, f"Uploaded invoice {d.get('invoice_no')}")
    return d

class PO(BaseModel):
    po_number: str
    vendor: str
    amount: float

@app.post("/api/pos")
def add_po(p: PO, u=Depends(user)):
    with DB.begin() as db:
        db.add(Row(kind="po", data=p.model_dump())); log(db, u, f"Added {p.po_number}")
    return p

FLOW = {"verify": ("Finance", "Pending review", "Verified"),
        "approve": ("Approver", "Verified", "Approved"),
        "pay": ("Finance", "Approved", "Paid"),
        "reject": (None, None, "Rejected")}

@app.post("/api/invoices/{iid}/{action}")
def act(iid: int, action: str, u=Depends(user)):
    if action not in FLOW: raise HTTPException(404, "Unknown action")
    role, before, after = FLOW[action]
    with DB.begin() as db:
        r = db.query(Row).filter_by(id=iid, kind="invoice").with_for_update().first()
        if not r: raise HTTPException(404, "Invoice not found")
        if (role and u["role"] != role) or (action == "reject" and u["role"] == "Admin"): raise HTTPException(403, "Your role cannot do this")
        now = r.data["status"]
        if (before and now != before) or now in ("Paid", "Rejected"):
            raise HTTPException(409, f"Not allowed while status is {now}")
        r.data = {**r.data, "status": after}
        log(db, u, f"{after}: invoice {r.data.get('invoice_no')}")
    return {"status": after}

@app.get("/api/data")
def data(u=Depends(user)):
    with DB() as db:
        out = {k: rows(db, k) for k in ("invoice", "po", "audit")}
        out["user"] = [{k: r[k] for k in ("id", "name", "role")} for r in rows(db, "user")] if u["role"] == "Admin" else []
        return out

@app.get("/")
def home(): return FileResponse(ROOT / "frontend/index.html")
app.mount("/static", StaticFiles(directory=ROOT / "frontend"))
