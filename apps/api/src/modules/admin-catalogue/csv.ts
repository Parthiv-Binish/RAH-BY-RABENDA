export type CsvRecord = { rowNumber: number; values: string[] };
export type ParsedCsv = { headers: string[]; records: CsvRecord[] };

export function parseCsv(source: string): ParsedCsv {
  const input = source.replace(/^\\uFEFF/, '');
  const records: CsvRecord[] = [];
  let headers: string[] | null = null;
  let values: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  let line = 1;
  let rowStart = 2;

  const pushField = () => { values.push(field); field = ''; closedQuote = false; };
  const pushRecord = () => {
    pushField();
    if (headers === null) {
      headers = values.map((value) => value.trim());
      if (headers.length === 0 || headers.some((value) => value.length === 0)) throw new Error('CSV header contains an empty column');
      const normalized = headers.map((value) => value.toLowerCase().replace(/[_ -]/g, ''));
      if (new Set(normalized).size !== normalized.length) throw new Error('CSV header contains duplicate columns');
    } else if (values.some((value) => value.trim().length > 0)) {
      if (values.length !== headers.length) throw new Error(`CSV row ${rowStart} has ${values.length} columns; expected ${headers.length}`);
      records.push({ rowNumber: rowStart, values });
    }
    values = [];
    rowStart = line;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') { field += '"'; index += 1; }
        else { quoted = false; closedQuote = true; }
      } else {
        field += char;
        if (char === '\n') line += 1;
        else if (char === '\r' && input[index + 1] !== '\n') line += 1;
      }
      continue;
    }
    if (closedQuote && char !== ',' && char !== '\\n' && char !== '\\r') {
      throw new Error('CSV has characters after a closing quote');
    }
    if (char === '"' && field.length === 0) { quoted = true; continue; }
    if (char === '"' && field.length > 0) throw new Error('CSV quote must begin a field');
    if (char === ',') { pushField(); continue; }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1;
      line += 1;
      closedQuote = false;
      pushRecord();
      continue;
    }
    field += char;
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field');
  if (field.length > 0 || values.length > 0) pushRecord();
  if (!headers) throw new Error('CSV is empty');
  return { headers, records };
}

const HEADER_MAP: Record<string, string> = {
  productcode: 'productCode', slug: 'slug', name: 'name', description: 'description',
  categoryid: 'categoryId', brandid: 'brandId', taxcategoryid: 'taxCategoryId',
  sourcestrategy: 'sourceStrategy', sku: 'sku', barcode: 'barcode',
  variantname: 'variantName', weightgrams: 'weightGrams', priceminor: 'priceMinor',
  compareatminor: 'compareAtMinor',
};

export function mapCatalogCsv(parsed: ParsedCsv): Array<{ rowNumber: number; data: Record<string, string> }> {
  const normalized = parsed.headers.map((header) => header.toLowerCase().replace(/[_ -]/g, ''));
  const mapped = normalized.map((header) => HEADER_MAP[header]);
  if (mapped.some((header) => !header)) throw new Error('CSV contains an unsupported column');
  const required = ['productCode', 'slug', 'name', 'categoryId', 'sku', 'priceMinor'];
  for (const name of required) if (!mapped.includes(name)) throw new Error(`CSV is missing required column: ${name}`);
  return parsed.records.map((record) => ({
    rowNumber: record.rowNumber,
    data: Object.fromEntries(mapped.map((name, index) => [name!, record.values[index]!.trim()])),
  }));
}
