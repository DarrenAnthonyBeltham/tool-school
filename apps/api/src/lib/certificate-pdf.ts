import PDFDocument from 'pdfkit';

export interface CertificatePdfInput {
  certificateCode: string;
  recipientName: string;
  courseTitle: string;
  category: string;
  level: string;
  completedChapters: number;
  completedLabs: number;
  averageQuizScore: number | null;
  issuedAt: Date;
  verificationUrl: string;
}

export async function generateCertificatePdfBuffer(
  input: CertificatePdfInput
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 48
    });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', (error: Error) => {
      reject(error);
    });

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;

    doc.rect(0, 0, pageWidth, pageHeight).fill('#FAFAFA');
    doc
      .rect(24, 24, pageWidth - 48, pageHeight - 48)
      .lineWidth(2)
      .strokeColor('#4F46E5')
      .stroke();
    doc
      .rect(34, 34, pageWidth - 68, pageHeight - 68)
      .lineWidth(0.75)
      .strokeColor('#D4D4D8')
      .stroke();

    doc
      .roundedRect(62, 58, 36, 36, 7)
      .fill('#4F46E5');
    doc
      .fontSize(15)
      .fillColor('#FFFFFF')
      .font('Courier-Bold')
      .text('>_', 62, 68, { width: 36, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#18181B')
      .text('TOOL SCHOOL', 108, 63);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#71717A')
      .text('Technical Playbooks & Project-Based Engineering Labs', 108, 81);

    doc
      .font('Courier-Bold')
      .fontSize(10)
      .fillColor('#4F46E5')
      .text(`CREDENTIAL ID: ${input.certificateCode}`, pageWidth - 310, 68, {
        width: 248,
        align: 'right'
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#4F46E5')
      .text('CERTIFICATE OF ENGINEERING COMPLETION', 62, 148, {
        width: pageWidth - 124,
        align: 'center',
        characterSpacing: 2.5
      });

    doc
      .font('Helvetica')
      .fontSize(12)
      .fillColor('#52525B')
      .text('This certifies that', 62, 184, {
        width: pageWidth - 124,
        align: 'center'
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(34)
      .fillColor('#09090B')
      .text(input.recipientName, 62, 210, {
        width: pageWidth - 124,
        align: 'center'
      });

    doc
      .font('Helvetica')
      .fontSize(12)
      .fillColor('#52525B')
      .text('has successfully completed the hands-on curriculum and assessments for', 62, 262, {
        width: pageWidth - 124,
        align: 'center'
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(21)
      .fillColor('#18181B')
      .text(input.courseTitle, 80, 290, {
        width: pageWidth - 160,
        align: 'center'
      });

    const statsParts = [
      `${input.category} · ${input.level}`,
      `${input.completedChapters} Chapters Completed`
    ];
    if (input.completedLabs > 0) {
      statsParts.push(
        `${input.completedLabs} Hands-On ${input.completedLabs === 1 ? 'Lab' : 'Labs'} Verified`
      );
    }
    if (input.averageQuizScore !== null) {
      statsParts.push(`Avg Quiz Score: ${input.averageQuizScore}%`);
    }

    doc
      .font('Courier')
      .fontSize(10.5)
      .fillColor('#3F3F46')
      .text(statsParts.join('   |   '), 62, 362, {
        width: pageWidth - 124,
        align: 'center'
      });

    doc
      .moveTo(90, 422)
      .lineTo(pageWidth - 90, 422)
      .lineWidth(0.75)
      .strokeColor('#E4E4E7')
      .stroke();

    const issuedFormatted = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(input.issuedAt);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#18181B')
      .text(issuedFormatted, 90, 444);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#71717A')
      .text('ISSUED DATE (UTC)', 90, 462);

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#18181B')
      .text('Tool School Verification Registry', pageWidth - 360, 444, {
        width: 270,
        align: 'right'
      });
    doc
      .font('Courier')
      .fontSize(8.5)
      .fillColor('#4F46E5')
      .text(input.verificationUrl, pageWidth - 410, 462, {
        width: 320,
        align: 'right'
      });

    doc.end();
  });
}
