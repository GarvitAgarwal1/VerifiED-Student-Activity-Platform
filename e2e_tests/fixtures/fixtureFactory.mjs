import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function createValidPngBuffer({ width = 64, height = 64, seed = 0 } = {}) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const seedNum = typeof seed === 'number' ? Math.abs(Math.trunc(seed)) : Array.from(String(seed)).reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 0);
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      const border = x < 4 || y < 4 || x >= width - 4 || y >= height - 4;
      let r = border ? 147 : 245;     // R (#9333ea purple border)
      let g = border ? 51 : 243;      // G
      let b = border ? 234 : 255;     // B
      if (seedNum !== 0 && x === 4 && y === 4) {
        r = 240 - (seedNum % 32);
        g = 240 - ((seedNum >>> 5) % 32);
        b = 250 - ((seedNum >>> 10) % 32);
      }
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const compressed = zlib.deflateSync(raw);
  const chunks = [
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
  ];
  if (seed !== 0 && seed !== undefined && seed !== null) {
    chunks.push(pngChunk('tEXt', Buffer.from(`Seed\0${String(seed)}`, 'ascii')));
  }
  chunks.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

function escapePdfText(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function createValidPdfBuffer({
  textLines = [
    'Certificate of Achievement',
    'Awarded to Student One',
    'Annual Hackathon 2025',
    'Date: 15 Nov 2025',
  ],
} = {}) {
  const streamOps = ['BT', '/F1 14 Tf', '72 720 Td'];
  textLines.forEach((line, idx) => {
    if (idx > 0) streamOps.push('0 -22 Td');
    streamOps.push(`(${escapePdfText(line)}) Tj`);
  });
  streamOps.push('ET');
  const streamContent = streamOps.join('\n') + '\n';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'ascii')} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'ascii');
}

export function createCorruptPdfBuffer() {
  return Buffer.from('%PDF-1.4\n%%CORRUPT-NOT-READABLE\n', 'ascii');
}

export function createEmptyBuffer() {
  return Buffer.alloc(0);
}

export function createDisguisedTxtBuffer() {
  return Buffer.from('Plain text pretending to be a certificate', 'utf8');
}

export function createDisguisedExeBuffer() {
  return Buffer.from('MZ\x90\x00\x03\x00\x00\x00FAKE_EXE_PAYLOAD', 'latin1');
}

export function createOversizedBuffer(bytes = 5 * 1024 * 1024 + 2048) {
  const header = Buffer.from('%PDF-1.4\n', 'ascii');
  const body = Buffer.alloc(bytes - header.length, 0x41);
  return Buffer.concat([header, body]);
}

export function escapeCsvField(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createValidStudentsCsv(rows) {
  const header = 'full_name,email,password,role,department_code,enrollment_no,year';
  const lines = rows.map((r) =>
    [
      r.full_name,
      r.email,
      r.password || 'Student@123',
      r.role || 'student',
      r.department_code || 'CSE',
      r.enrollment_no || '',
      r.year ?? 2,
    ]
      .map(escapeCsvField)
      .join(',')
  );
  return Buffer.from([header, ...lines].join('\n'), 'utf8');
}

export function createMalformedCsv(duplicateEmail = 'student1@demo.com') {
  return Buffer.from(
    [
      'full_name,email,password,role,department_code,enrollment_no,year',
      `Duplicate User,${duplicateEmail},Student@123,student,CSE,DUP001,2`,
      'Bad Dept User,baddept_csv@demo.com,Student@123,student,NONEXISTENT_DEPT,BAD001,2',
      'Missing Email,,Student@123,student,CSE,MISS001,2',
    ].join('\n'),
    'utf8'
  );
}
