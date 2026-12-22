import { jsPDF } from 'jspdf';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { saveAs } from 'file-saver';
import { ReportOutput, ResearchProject } from '../types/research';

function sanitizeFileName(title: string): string {
  return (title || 'research-report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export function exportReportToPDF(project: ResearchProject, report: ReportOutput): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 52;
  const maxWidth = doc.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Title header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(report.title || project.title, maxWidth);
  ensureSpace(titleLines.length * 22 + 30);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `ResearchFlow AI  |  Domain: ${project.domain}  |  Type: ${project.researchType}  |  Approach: ${project.researchApproach}`,
    margin,
    y
  );
  y += 14;
  doc.text(`Generated: ${new Date(report.generatedAtIso).toLocaleString()}`, margin, y);
  y += 16;

  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, margin + maxWidth, y);
  y += 22;

  const sections: { heading: string; content: string }[] = [
    { heading: '1. Abstract', content: report.abstract },
    { heading: '2. Introduction', content: report.introduction },
    { heading: '3. Problem Statement', content: report.problemStatement },
    { heading: '4. Research Objectives', content: report.researchObjectives },
    { heading: '5. Literature Review', content: report.literatureReview },
    { heading: '6. Research Gap', content: report.researchGap },
    { heading: '7. Research Methodology', content: report.researchMethodology },
    { heading: '8. Dataset Description', content: report.datasetDescription },
    { heading: '9. Hypotheses', content: report.hypothesisSection },
    { heading: '10. Experimental Results', content: report.experimentalResults },
    { heading: '11. Discussion', content: report.discussion },
    { heading: '12. Critic Evaluation', content: report.criticEvaluation },
    { heading: '13. Conclusion', content: report.conclusion },
    { heading: '14. Limitations', content: report.limitations },
  ];

  for (const sec of sections) {
    const body = sec.content?.trim() || 'Section not available for this run.';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    ensureSpace(34);
    doc.text(sec.heading, margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(body, maxWidth);
    for (const line of lines) {
      ensureSpace(15);
      doc.text(line, margin, y);
      y += 14;
    }
    y += 10;
  }

  // References
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  ensureSpace(34);
  doc.text('15. References', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  if (report.references.length === 0) {
    doc.text('No external references were retrieved for this report.', margin, y);
  } else {
    for (const ref of report.references) {
      const refText = `[${ref.index}] ${ref.citation}${ref.url ? ` — ${ref.url}` : ''}`;
      const lines = doc.splitTextToSize(refText, maxWidth);
      for (const line of lines) {
        ensureSpace(14);
        doc.text(line, margin, y);
        y += 13;
      }
      y += 4;
    }
  }

  doc.save(`${sanitizeFileName(project.title)}.pdf`);
}

export async function exportReportToDOCX(project: ResearchProject, report: ReportOutput): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      text: report.title || project.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `ResearchFlow AI  |  ${project.domain}  |  ${project.researchType}  |  ${project.researchApproach}`,
          italics: true,
          color: '64748B',
          size: 20,
        }),
      ],
      spacing: { after: 80 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated: ${new Date(report.generatedAtIso).toLocaleString()}`,
          color: '64748B',
          size: 18,
        }),
      ],
      spacing: { after: 280 },
    }),
  ];

  const sections: { heading: string; content: string }[] = [
    { heading: '1. Abstract', content: report.abstract },
    { heading: '2. Introduction', content: report.introduction },
    { heading: '3. Problem Statement', content: report.problemStatement },
    { heading: '4. Research Objectives', content: report.researchObjectives },
    { heading: '5. Literature Review', content: report.literatureReview },
    { heading: '6. Research Gap', content: report.researchGap },
    { heading: '7. Research Methodology', content: report.researchMethodology },
    { heading: '8. Dataset Description', content: report.datasetDescription },
    { heading: '9. Hypotheses', content: report.hypothesisSection },
    { heading: '10. Experimental Results', content: report.experimentalResults },
    { heading: '11. Discussion', content: report.discussion },
    { heading: '12. Critic Evaluation', content: report.criticEvaluation },
    { heading: '13. Conclusion', content: report.conclusion },
    { heading: '14. Limitations', content: report.limitations },
  ];

  for (const sec of sections) {
    children.push(
      new Paragraph({
        text: sec.heading,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 100 },
      })
    );
    const paragraphs = (sec.content || 'Section not available for this run.').split(/\n\n+/);
    for (const p of paragraphs) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: p.trim(), size: 22 })],
          spacing: { after: 120 },
        })
      );
    }
  }

  children.push(
    new Paragraph({
      text: '15. References',
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 100 },
    })
  );

  if (report.references.length === 0) {
    children.push(new Paragraph({ text: 'No external references were retrieved for this report.' }));
  } else {
    for (const ref of report.references) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `[${ref.index}] ${ref.citation}`, size: 20 }),
            ...(ref.url ? [new TextRun({ text: `  ${ref.url}`, color: '2563EB', size: 18 })] : []),
          ],
          spacing: { after: 80 },
        })
      );
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${sanitizeFileName(project.title)}.docx`);
}
