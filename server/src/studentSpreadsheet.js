import { extname } from 'node:path';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { fail } from './middleware.js';
import { admissionNumber } from './studentIdentity.js';

const maxRows = 5000;
const headers = {
  admissionNo: ['admissionno', 'admissionnumber', 'admissionid', 'admnno', 'admno'],
  name: ['studentname', 'name'],
  className: ['classcourse', 'class', 'course'],
  phone: ['phone', 'phonenumber', 'mobile'],
  email: ['email', 'emailaddress'],
};
const clean = value => value.trim().replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();
const fields = z.object({
  admissionNo: admissionNumber,
  name: z.string().min(1).max(160),
  className: z.string().max(160),
  phone: z.string().max(64),
  email: z.union([z.string().email().max(254), z.literal('')]),
});

export function parseStudentFile(buffer, filename) {
  const extension = extname(filename).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(extension)) fail(400, 'Choose an .xlsx, .xls, or .csv file.');
  if (!Buffer.isBuffer(buffer) || !buffer.length) fail(400, 'Choose a non-empty student list.');

  let sheet;
  try {
    const options = { sheets: 0, sheetRows: maxRows + 2, cellHTML: false, raw: true };
    let book;
    if (extension === '.csv') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      if (text.includes('\0')) throw new Error('Invalid CSV');
      book = XLSX.read(text, { ...options, type: 'string' });
    } else {
      const magic = buffer.subarray(0, 4).toString('hex');
      if (extension === '.xlsx' && magic !== '504b0304') throw new Error('Invalid XLSX');
      if (extension === '.xls' && magic !== 'd0cf11e0' && !/^09(?:00|02|04|08)/.test(magic)) throw new Error('Invalid XLS');
      book = XLSX.read(buffer, { ...options, type: 'buffer' });
    }
    sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet?.['!ref']) throw new Error('Empty sheet');
  } catch {
    fail(400, 'Could not read the first worksheet. Use an unprotected Excel workbook or a UTF-8 CSV.');
  }

  const range = XLSX.utils.decode_range(sheet['!ref']);
  const fullRange = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (fullRange.e.r > maxRows) fail(400, `Upload at most ${maxRows} student rows per file.`);
  const cell = (r, c) => c < 0 ? undefined : sheet[XLSX.utils.encode_cell({ r, c })];
  const format = value => clean(value ? XLSX.utils.format_cell(value) : '');
  const columns = Array.from({ length: range.e.c + 1 }, (_, c) => format(cell(0, c)).toLowerCase().replace(/[^a-z0-9]/g, ''));
  const indexes = Object.fromEntries(Object.entries(headers).map(([key, names]) => [key, columns.findIndex(value => names.includes(value))]));
  if (indexes.admissionNo < 0 || indexes.name < 0) fail(400, 'The first row must include Admission No and Student Name.');

  const issues = [];
  const rows = [];
  const occurrences = new Map();
  let skipped = 0;
  for (let row = 1; row <= range.e.r; row++) {
    const cells = Object.fromEntries(Object.entries(indexes).map(([key, col]) => [key, cell(row, col)]));
    const values = Object.fromEntries(Object.entries(cells).map(([key, value]) => [key, format(value)]));
    if (!Object.values(values).some(Boolean) && !Object.values(cells).some(value => value?.f)) { skipped++; continue; }
    const id = admissionNumber.safeParse(values.admissionNo);
    if (id.success) occurrences.set(id.data, (occurrences.get(id.data) || 0) + 1);
    rows.push({ row: row + 1, values, id: id.success ? id.data : null, hasFormula: Object.values(cells).some(value => value?.f) });
  }

  const students = [];
  for (const { row, values, id, hasFormula } of rows) {
    const parsed = fields.safeParse({ ...values, email: values.email.toLowerCase() });
    const problem = occurrences.get(id) > 1 ? `Duplicate admission number ${id}.` : hasFormula ? 'Use plain values in student columns.'
      : !parsed.success ? `Check ${parsed.error.issues.map(issue => issue.path[0]).join(', ')}.` : null;
    if (problem) { skipped++; issues.push({ row, message: problem }); }
    else students.push({ row, ...Object.fromEntries(Object.entries(parsed.data).filter(([key]) => indexes[key] >= 0)) });
  }
  return { students, skipped, issues };
}

export function exportStudentFile(students) {
  const header = ['Admission No', 'Student Name', 'Class/Course', 'Phone', 'Email', 'Registration Status', 'Registered Date', 'Last Login', 'Account Status'];
  // SheetJS writes strings as text cells, including values beginning with '='.
  const rows = students.map(row => [row.admissionNo, row.name, row.className, row.phone, row.email,
    row.isRegistered ? 'Registered' : 'Not registered', row.registeredAt?.toISOString() ?? '',
    row.lastLoginAt?.toISOString() ?? '', row.disabledAt ? 'Disabled' : 'Enabled']);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([header, ...rows]), 'Students');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
}
