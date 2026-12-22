# Nexora – Finance & Invoice Automation System

Nexora AI is an AI-powered finance management system designed to simplify invoice processing and automate financial document verification. It helps companies extract invoice details, identify duplicate invoices, detect possible mismatches, and manage invoice approval workflows.

## 🚀 Getting Started

Run the following commands from the project folder:

```bash
pip install -r requirements.txt
python demo.py
uvicorn main:app --app-dir backend
```

Open the application in your browser:

**http://127.0.0.1:8000**

## 🔐 Demo Login Credentials

| Role | Username | Password |
|---|---|---|
| Admin | admin | admin123 |
| Finance | finance | finance123 |
| Approver | approver | approver123 |

**Note:** New accounts are assigned the Finance role by default. Admin users can change user roles from the **Users** page.

## ✨ Key Features

- Upload invoices in PDF, PNG, and JPG formats.
- Extract invoice information automatically.
- Identify duplicate invoices.
- Detect invoice amount mismatches.
- Review potential invoice risks.
- Manage invoice approval and rejection workflows.
- Role-based access for Admin, Finance, and Approver.
- Dashboard for invoice and finance activity tracking.
- Audit trail for tracking important actions.

## 🛠️ Technologies Used

- **Backend:** Python, FastAPI
- **Frontend:** HTML, CSS, JavaScript
- **Database:** SQLite
- **AI Integration:** Google Gemini API
- **Document Processing:** PDF text extraction and OCR
- **Authentication:** Role-Based Access Control

## 📄 Invoice Upload Requirements

- Supported formats: PDF, PNG, JPG
- Maximum file size: 10 MB

Set `GEMINI_API_KEY` in your `.env` file to enable Gemini AI-based invoice extraction.

Without a Gemini API key:
- PDF files use local text extraction.
- Image files use local OCR.

## ⚙️ Environment Configuration

Copy `.env.example` to `.env` and configure your local settings.

Never commit your `.env` file to GitHub because it may contain API keys, passwords, or other sensitive information.

## 🔒 Security Note

The demo login credentials are intended only for local testing. Change default credentials and configure secure authentication settings before any production deployment.

## 🎯 Project Objective

The main objective of Nexora AI is to reduce manual invoice processing, improve financial accuracy, save time, and make invoice management more efficient through AI-powered automation.

---

**Nexora – Making Finance Smarter Through Automation.**
