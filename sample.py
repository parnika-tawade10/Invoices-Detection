from reportlab.pdfgen import canvas
c = canvas.Canvas("sample_invoice.pdf")
for i, line in enumerate(["Vendor: Acme Corp", "Invoice No: INV-1001", "Date: 2026-12-01", "PO Number: PO-7781", "GST: 1800.00", "Total: 11800.00"]):
    c.drawString(72, 780 - i * 22, line)
c.save()
