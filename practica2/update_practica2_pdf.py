import os
from io import BytesIO

from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas


ROOT = os.path.dirname(os.path.abspath(__file__))
PDF_PATH = os.path.join(ROOT, "INFORME_PRACTICA_2.pdf")
IMAGE_PATH = os.path.join(ROOT, "capturas", "15-herramienta-web.png")

source = PdfReader(PDF_PATH)
page_buffer = BytesIO()
page_canvas = canvas.Canvas(page_buffer, pagesize=letter)
page_width, page_height = letter

page_canvas.setFillColor(colors.HexColor("#12243A"))
page_canvas.setFont("Helvetica-Bold", 17)
page_canvas.drawString(0.7 * inch, page_height - 0.8 * inch, "Evidencia web y vectorial - figuras 13 y 15")
page_canvas.setFillColor(colors.HexColor("#40536B"))
page_canvas.setFont("Helvetica", 9.5)
page_canvas.drawString(
    0.7 * inch,
    page_height - 1.12 * inch,
    "La captura muestra fuentes enlazadas, Qdrant y la configuracion de chunking.",
)

image = ImageReader(IMAGE_PATH)
image_width, image_height = image.getSize()
max_width = page_width - 1.4 * inch
max_height = 5.2 * inch
scale = min(max_width / image_width, max_height / image_height)
draw_width, draw_height = image_width * scale, image_height * scale
page_canvas.drawImage(
    image,
    (page_width - draw_width) / 2,
    page_height - 1.45 * inch - draw_height,
    width=draw_width,
    height=draw_height,
    preserveAspectRatio=True,
    mask="auto",
)

page_canvas.setFillColor(colors.HexColor("#53657A"))
page_canvas.setFont("Helvetica", 8)
page_canvas.drawString(
    0.7 * inch,
    0.65 * inch,
    "Renombrar/eliminar una conversacion sigue pendiente.",
)
page_canvas.drawRightString(
    page_width - 0.7 * inch,
    0.4 * inch,
    "La Cripta | Practica de Agno #2",
)
page_canvas.showPage()
page_canvas.save()
page_buffer.seek(0)

writer = PdfWriter()
for existing_page in source.pages[:-1]:
    writer.add_page(existing_page)
writer.append_pages_from_reader(PdfReader(page_buffer))
with open(PDF_PATH, "wb") as output:
    writer.write(output)

print(f"PDF actualizado: {len(writer.pages)} paginas con la evidencia web y vectorial.")
