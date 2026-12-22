"""Fills the app with DEMO data for a presentation. Run once: python demo.py"""
import sys; sys.path.insert(0, "backend")
import main as m
with m.DB.begin() as db:
    if m.rows(db, "invoice"): sys.exit("Invoices already exist. Delete invoice.db to reload demo data.")
    for n, v, a in [("PO-2001", "Tech Solutions", 250000), ("PO-2002", "NetLink", 45000), ("PO-2003", "OfficeMart", 18500)]:
        db.add(m.Row(kind="po", data={"po_number": n, "vendor": v, "amount": a}))
    for v, no, po, total, status, items in [
        ("NetLink", "NL-311", "PO-2002", 45000, "Paid", "Internet service"),
        ("OfficeMart", "OM-87", "PO-2003", 18500, "Approved", "Office supplies"),
        ("Tech Solutions", "INV-1025", "PO-2001", 250000, "Verified", "5 x Laptop"),
        ("Tech Solutions", "INV-1026", "PO-2001", 300000, "Pending review", "5 x Laptop"),
        ("OfficeMart", "OM-87", "PO-2003", 18500, "Rejected", "Office supplies")]:
        d = dict(vendor=v, invoice_no=no, po_number=po, total=total, gst=round(total * 18 / 118, 2),
                 date="2026-12-20", items=[items], category="Purchase", summary="Demo record.")
        d.update(flags=m.check(d, m.rows(db, "invoice"), m.rows(db, "po")), status=status)
        db.add(m.Row(kind="invoice", data=d)); m.log(db, {"name": "demo"}, f"Added invoice {no} ({status})")
print("Demo data added")
