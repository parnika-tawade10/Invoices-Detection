# Nexora AI

Run these commands from this project folder:

    pip install -r requirements.txt
    python demo.py
    uvicorn main:app --app-dir backend

Open http://127.0.0.1:8000
Logins: admin/admin123, finance/finance123, approver/approver123
New accounts start as Finance; Admin changes roles on the Users page.

Invoice uploads accept PDF, PNG, and JPG files under 10 MB. Set `GEMINI_API_KEY` in `.env` to enable Gemini AI extraction; without it, PDFs use text extraction and images use local OCR.

Copy `.env.example` to `.env` to configure the app locally. Never commit `.env`; it may contain API keys or passwords. The listed demo logins are for local testing only.
