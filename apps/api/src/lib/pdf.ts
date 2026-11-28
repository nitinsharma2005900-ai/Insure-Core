import PDFDocument from 'pdfkit';

export interface PdfSection {
  heading: string;
  rows: Array<[string, string]>;
}

/**
 * Generates a real, multi-section enterprise PDF buffer in memory (serverless-safe).
 */
export function generateInsureCorePdf(
  title: string,
  subtitle: string,
  referenceNumber: string,
  sections: PdfSection[],
  footerNote = 'InsureCore Enterprise Insurance Platform — Synthetic Educational Demonstration'
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header banner (Deep Emerald #064E3B)
    doc.rect(0, 0, doc.page.width, 96).fill('#064E3B');
    doc.fillColor('#FAF8F5').fontSize(20).font('Helvetica-Bold').text('INSURECORE', 48, 28);
    doc.fontSize(10).font('Helvetica').fillColor('#D4AF37').text('DIGITAL POLICY, UNDERWRITING & CLAIMS PLATFORM', 48, 54);
    doc.fillColor('#FAF8F5').fontSize(10).text(`Ref: ${referenceNumber}`, 48, 32, { align: 'right' });
    doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, 48, 48, { align: 'right' });

    // Title
    doc.moveDown(3.2);
    doc.fillColor('#111827').fontSize(18).font('Helvetica-Bold').text(title, 48);
    doc.fillColor('#4B5563').fontSize(11).font('Helvetica').text(subtitle, 48);
    doc.moveDown(0.8);
    doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor('#D1D5DB').stroke();
    doc.moveDown(1);

    // Sections
    for (const section of sections) {
      doc.fillColor('#064E3B').fontSize(12).font('Helvetica-Bold').text(section.heading, 48);
      doc.moveDown(0.4);
      for (const [label, value] of section.rows) {
        const y = doc.y;
        doc.fillColor('#374151').fontSize(10).font('Helvetica-Bold').text(`${label}:`, 48, y, { width: 170 });
        doc.fillColor('#111827').fontSize(10).font('Helvetica').text(value || '—', 225, y, { width: 320 });
        doc.moveDown(0.35);
      }
      doc.moveDown(0.8);
    }

    // Footer
    doc.moveTo(48, doc.page.height - 68).lineTo(doc.page.width - 48, doc.page.height - 68).strokeColor('#E5E7EB').stroke();
    doc.fillColor('#6B7280').fontSize(8.5).font('Helvetica').text(footerNote, 48, doc.page.height - 54, {
      align: 'center',
      width: doc.page.width - 96,
    });

    doc.end();
  });
}
