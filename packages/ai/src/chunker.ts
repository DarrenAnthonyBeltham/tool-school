import { createHash } from 'node:crypto';
import type { ChapterChunkMetadata, ChapterChunkType } from '@tool-school/shared';
import { PDFParse } from 'pdf-parse';
import { AI_TUNING } from './config';

export interface TextChunk {
  chunkIndex: number;
  content: string;
  contentHash: string;
  metadata: ChapterChunkMetadata;
}

export interface ChunkingOptions {
  targetChars?: number;
  overlapChars?: number;
  maxCodeBlockChars?: number;
}

interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

interface MarkdownSection {
  heading: string | null;
  body: string;
  isLab: boolean;
}

interface ContentBlock {
  kind: 'prose' | 'code';
  text: string;
  fenceLine?: string;
  fenceChar?: string;
  fenceLength?: number;
}

const DEFAULT_TARGET_CHARS = AI_TUNING.chunkTargetChars;
const DEFAULT_OVERLAP_CHARS = AI_TUNING.chunkOverlapChars;
const DEFAULT_MAX_CODE_BLOCK_CHARS = 2800;

export function slugifyHeading(heading: string | null): string | null {
  if (!heading) {
    return null;
  }
  const slug = heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug.length > 0 ? slug : null;
}

export function computeChunkContentHash(
  content: string,
  metadata: ChapterChunkMetadata
): string {
  return createHash('sha256')
    .update(
      [
        metadata.chapterTitle,
        metadata.heading ?? '',
        String(metadata.page ?? ''),
        metadata.chunkType ?? '',
        content
      ].join('\n')
    )
    .digest('hex');
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseFenceOpen(line: string): { fenceChar: string; fenceLength: number } | null {
  const match = /^(`{3,}|~{3,})/.exec(line.trimStart());
  if (!match || !match[1]) {
    return null;
  }
  return {
    fenceChar: match[1][0] ?? '`',
    fenceLength: match[1].length
  };
}

function isFenceClose(line: string, fenceChar: string, fenceLength: number): boolean {
  const trimmed = line.trim();
  if (trimmed.length < fenceLength) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== fenceChar) {
      return false;
    }
  }
  return true;
}

function splitMarkdownIntoSections(markdown: string): MarkdownSection[] {
  const normalized = normalizeWhitespace(markdown);
  if (!normalized) {
    return [];
  }

  const lines = normalized.split('\n');
  const sections: MarkdownSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];
  let inLabSection = false;
  let currentIsLab = false;
  let activeFence: { fenceChar: string; fenceLength: number } | null = null;

  for (const line of lines) {
    if (activeFence) {
      currentLines.push(line);
      if (isFenceClose(line, activeFence.fenceChar, activeFence.fenceLength)) {
        activeFence = null;
      }
      continue;
    }

    const fenceOpen = parseFenceOpen(line);
    if (fenceOpen) {
      activeFence = fenceOpen;
      currentLines.push(line);
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const accumulated = currentLines.join('\n').trim();
      if (accumulated.length > 0) {
        sections.push({
          heading: currentHeading,
          body: accumulated,
          isLab: currentIsLab
        });
      }
      const nextHeading = headingMatch[2].trim();
      if (nextHeading.startsWith('[Hands-On Lab]')) {
        inLabSection = true;
      }
      currentHeading = nextHeading;
      currentIsLab = inLabSection;
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  const trailing = currentLines.join('\n').trim();
  if (trailing.length > 0) {
    sections.push({
      heading: currentHeading,
      body: trailing,
      isLab: currentIsLab
    });
  }

  return sections;
}

function splitTextWithOverlap(
  text: string,
  targetChars: number,
  overlapChars: number
): string[] {
  const cleaned = normalizeWhitespace(text);
  if (cleaned.length === 0) {
    return [];
  }
  if (cleaned.length <= targetChars) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + targetChars, cleaned.length);

    if (end < cleaned.length) {
      const paragraphBreak = cleaned.lastIndexOf('\n\n', end);
      const sentenceBreak = cleaned.lastIndexOf('. ', end);
      const minAcceptableBreak = start + Math.floor(targetChars * 0.55);

      if (paragraphBreak >= minAcceptableBreak) {
        end = paragraphBreak + 2;
      } else if (sentenceBreak >= minAcceptableBreak) {
        end = sentenceBreak + 2;
      }
    }

    const slice = cleaned.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push(slice);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextStart = Math.max(end - overlapChars, start + 1);
    start = nextStart;
  }

  return chunks;
}

function parseSectionBlocks(text: string): ContentBlock[] {
  const lines = text.split('\n');
  const blocks: ContentBlock[] = [];
  let proseLines: string[] = [];
  let codeLines: string[] = [];
  let activeFence: { fenceLine: string; fenceChar: string; fenceLength: number } | null =
    null;

  const flushProse = () => {
    const prose = proseLines.join('\n').trim();
    if (prose.length > 0) {
      blocks.push({ kind: 'prose', text: prose });
    }
    proseLines = [];
  };

  for (const line of lines) {
    if (activeFence) {
      codeLines.push(line);
      if (isFenceClose(line, activeFence.fenceChar, activeFence.fenceLength)) {
        blocks.push({
          kind: 'code',
          text: codeLines.join('\n').trim(),
          fenceLine: activeFence.fenceLine,
          fenceChar: activeFence.fenceChar,
          fenceLength: activeFence.fenceLength
        });
        codeLines = [];
        activeFence = null;
      }
      continue;
    }

    const fenceOpen = parseFenceOpen(line);
    if (fenceOpen) {
      flushProse();
      activeFence = {
        fenceLine: line.trimStart(),
        fenceChar: fenceOpen.fenceChar,
        fenceLength: fenceOpen.fenceLength
      };
      codeLines = [line];
    } else {
      proseLines.push(line);
    }
  }

  if (activeFence && codeLines.length > 0) {
    const closeFence = activeFence.fenceChar.repeat(activeFence.fenceLength);
    blocks.push({
      kind: 'code',
      text: `${codeLines.join('\n').trim()}\n${closeFence}`,
      fenceLine: activeFence.fenceLine,
      fenceChar: activeFence.fenceChar,
      fenceLength: activeFence.fenceLength
    });
  } else {
    flushProse();
  }

  return blocks;
}

function splitOversizedCodeBlock(
  block: ContentBlock,
  maxCodeBlockChars: number
): string[] {
  if (block.text.length <= maxCodeBlockChars) {
    return [block.text];
  }

  const lines = block.text.split('\n');
  const openFence = block.fenceLine ?? lines[0] ?? '```';
  const fenceChar = block.fenceChar ?? '`';
  const fenceLength = block.fenceLength ?? 3;
  const closeFence = fenceChar.repeat(fenceLength);

  const hasClosingLine =
    lines.length > 1 && isFenceClose(lines[lines.length - 1] ?? '', fenceChar, fenceLength);
  const bodyLines = lines.slice(1, hasClosingLine ? -1 : lines.length);
  const overhead = openFence.length + closeFence.length + 2;
  const maxBodyChars = Math.max(200, maxCodeBlockChars - overhead);

  const slices: string[] = [];
  let buffer: string[] = [];
  let bufferChars = 0;

  for (const line of bodyLines) {
    const lineCost = line.length + (buffer.length > 0 ? 1 : 0);
    if (buffer.length > 0 && bufferChars + lineCost > maxBodyChars) {
      slices.push(`${openFence}\n${buffer.join('\n')}\n${closeFence}`);
      buffer = [line];
      bufferChars = line.length;
    } else {
      buffer.push(line);
      bufferChars += lineCost;
    }
  }

  if (buffer.length > 0) {
    slices.push(`${openFence}\n${buffer.join('\n')}\n${closeFence}`);
  }

  return slices;
}

function splitSectionPreservingCodeBlocks(
  text: string,
  targetChars: number,
  overlapChars: number,
  maxCodeBlockChars: number
): string[] {
  const blocks = parseSectionBlocks(text);
  const atomicBlocks: Array<{ kind: 'prose' | 'code'; text: string }> = [];

  for (const block of blocks) {
    if (block.kind === 'code') {
      const codeSlices = splitOversizedCodeBlock(block, maxCodeBlockChars);
      for (const slice of codeSlices) {
        atomicBlocks.push({ kind: 'code', text: slice });
      }
    } else if (block.text.length > targetChars) {
      const proseSlices = splitTextWithOverlap(block.text, targetChars, overlapChars);
      for (const slice of proseSlices) {
        atomicBlocks.push({ kind: 'prose', text: slice });
      }
    } else {
      atomicBlocks.push({ kind: 'prose', text: block.text });
    }
  }

  const chunks: string[] = [];
  let currentParts: Array<{ kind: 'prose' | 'code'; text: string }> = [];
  let currentChars = 0;

  const flush = () => {
    if (currentParts.length === 0) {
      return;
    }
    const merged = currentParts
      .map((part) => part.text)
      .join('\n\n')
      .trim();
    if (merged.length > 0) {
      chunks.push(merged);
    }
    currentParts = [];
    currentChars = 0;
  };

  for (const block of atomicBlocks) {
    const separatorChars = currentParts.length > 0 ? 2 : 0;
    const limit = block.kind === 'code' ? Math.max(targetChars, maxCodeBlockChars) : targetChars;

    if (currentParts.length > 0 && currentChars + separatorChars + block.text.length > limit) {
      const lastPart = currentParts[currentParts.length - 1];
      flush();

      if (
        overlapChars > 0 &&
        lastPart?.kind === 'prose' &&
        lastPart.text.length <= overlapChars &&
        lastPart.text.length + 2 + block.text.length <= limit
      ) {
        currentParts = [lastPart];
        currentChars = lastPart.text.length;
      }
    }

    const nextSep = currentParts.length > 0 ? 2 : 0;
    currentParts.push(block);
    currentChars += nextSep + block.text.length;
  }

  flush();
  return chunks;
}

function classifyMarkdownChunkType(content: string, isLab: boolean): ChapterChunkType {
  if (isLab) {
    return 'lab';
  }
  if (/(^|\n)(`{3,}|~{3,})/.test(content)) {
    return 'code';
  }
  return 'concept';
}

export async function extractPdfPages(pdfBuffer: Buffer): Promise<ExtractedPdfPage[]> {
  const parser = new PDFParse({ data: pdfBuffer });

  try {
    const result = await parser.getText();
    if ('pages' in result && Array.isArray(result.pages) && result.pages.length > 0) {
      const pages: ExtractedPdfPage[] = [];
      for (const [idx, pageObj] of result.pages.entries()) {
        if (
          typeof pageObj === 'object' &&
          pageObj !== null &&
          'text' in pageObj &&
          typeof pageObj.text === 'string'
        ) {
          const pageNum =
            'num' in pageObj && typeof pageObj.num === 'number'
              ? pageObj.num
              : idx + 1;
          const cleaned = normalizeWhitespace(pageObj.text);
          if (cleaned.length > 0) {
            pages.push({ pageNumber: pageNum, text: cleaned });
          }
        }
      }
      if (pages.length > 0) {
        return pages;
      }
    }

    const rawText = typeof result.text === 'string' ? result.text : '';
    const splitByFormFeed = rawText
      .split('\f')
      .map((segment) => normalizeWhitespace(segment))
      .filter((segment) => segment.length > 0);

    return splitByFormFeed.map((text, index) => ({
      pageNumber: index + 1,
      text
    }));
  } finally {
    await parser.destroy();
  }
}

export function chunkChapterContent(params: {
  chapterTitle: string;
  markdown: string;
  pdfPages?: ExtractedPdfPage[];
  options?: ChunkingOptions;
}): TextChunk[] {
  const targetChars = params.options?.targetChars ?? DEFAULT_TARGET_CHARS;
  const overlapChars = params.options?.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const maxCodeBlockChars =
    params.options?.maxCodeBlockChars ?? DEFAULT_MAX_CODE_BLOCK_CHARS;
  const output: TextChunk[] = [];

  const mdSections = splitMarkdownIntoSections(params.markdown);
  for (const section of mdSections) {
    const slices = splitSectionPreservingCodeBlocks(
      section.body,
      targetChars,
      overlapChars,
      maxCodeBlockChars
    );
    const anchorSlug = slugifyHeading(section.heading);

    for (const slice of slices) {
      const metadata: ChapterChunkMetadata = {
        chapterTitle: params.chapterTitle,
        heading: section.heading,
        page: null,
        anchorSlug,
        chunkType: classifyMarkdownChunkType(slice, section.isLab)
      };
      output.push({
        chunkIndex: output.length,
        content: slice,
        contentHash: computeChunkContentHash(slice, metadata),
        metadata
      });
    }
  }

  for (const pdfPage of params.pdfPages ?? []) {
    const slices = splitTextWithOverlap(pdfPage.text, targetChars, overlapChars);
    const heading = `PDF Page ${pdfPage.pageNumber}`;
    const anchorSlug = slugifyHeading(heading);

    for (const slice of slices) {
      const metadata: ChapterChunkMetadata = {
        chapterTitle: params.chapterTitle,
        heading,
        page: pdfPage.pageNumber,
        anchorSlug,
        chunkType: 'pdf'
      };
      output.push({
        chunkIndex: output.length,
        content: slice,
        contentHash: computeChunkContentHash(slice, metadata),
        metadata
      });
    }
  }

  return output;
}
