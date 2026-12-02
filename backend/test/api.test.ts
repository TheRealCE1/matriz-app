import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { all, one } from '../src/db/connection.ts';
import { importLegacy, importWorkbook } from '../src/modules/import/importer.ts';
import { parseDate, parsePercent } from '../src/modules/import/parser.ts';
import { loginAs, makeTestApp, type TestApp } from './helpers.ts';

const save = async (wb: ExcelJS.Workbook) => Buffer.from(await wb.xlsx.writeBuffer());

/** Matriz general mínima con datos ficticios (misma disposición que el archivo real). */
function generalBook(level: unknown = 2) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Matriz General');
  const p = ['', '', '', '', '', ''];
  ws.addRow([]);
  ws.addRow([]);
  ws.addRow([...p, 'C-MOA0-00', 'C-MOA0-01', 'C-KT71-00', '']);
  ws.addRow([...p, 'Linea A0', '', 'SOLDADURA KTL', '']);
  ws.addRow([...p, '', '', 7.1, '']);
  ws.addRow(['#', 'Nombre', 'Área', 'CeCo', 'Turno', 'Puesto', 'Armar', 'Sellar', 'Soldar', 99]);
  ws.addRow([101, 'PEÑA LÓPEZ, ANA', 'A0', 1, 'Matutino', 'OPERADOR', level, 52, 4, 7]);
  ws.addRow([102, 'RUIZ SOTO, LUIS', 'A0', 1, 'Nocturno', 'OPERADOR', 0, 3, 'w', 7]);
  return save(wb);
}

function intranetBook() {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('PG CTT2');
  const ws = wb.addWorksheet('MA0');
  ws.addRow(['', '', '', 'C-MOA0-00', 'C-LDUR-00', 'C-ZFMC-00']);
  ws.addRow(['Líder', '', '', 'Línea A0']);
  ws.addRow(['Nómina', 'Nombre', 'Turno', 'Armar', 'Carga', 'TPM']);
  ws.getCell('D3').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF0000' } };
  // El nivel 1 de C-MOA0-00 se ignora: manda la matriz general.
  ws.addRow([101, 'PEÑA LÓPEZ, ANA', 'Matutino', 1, 3, 2]);
  const cs = wb.addWorksheet('Soldadura básica');
  cs.addRow(['Número', 'Nombre', 'Tomado', 'Curso']);
  cs.addRow([103, 'MORA DÍAZ, EVA', new Date('2026-01-05T00:00:00Z'), '"SOLDADURA"']);
  return save(wb);
}

function historyBook(rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow([
    'ID CERTIFICACION',
    'CÓDIGO',
    'NOMBRE COMPLETO',
    'LINEA',
    'OPERACIONES',
    'MOTIVO',
    'CERTIFICACION',
    'HRS CERTIFICACIONES',
    'REALIZADA',
  ]);
  rows.forEach((r) => ws.addRow(r));
  return save(wb);
}

let t: TestApp;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(async () => {
  await t.app.close();
  t.db.close();
});

describe('importación', () => {
  it('lee la matriz general, reporta niveles inválidos y no duplica al reimportar', async () => {
    for (let i = 0; i < 2; i++) {
      const s = await importWorkbook(t.db, await generalBook());
      expect(s.counts).toEqual({ Operaciones: 3, Personas: 2, Habilidades: 3 });
      expect(s.errorRows.map((e) => e.where)).toEqual(['H7', 'I8']);
    }
    expect(all(t.db, 'SELECT employee, code, level FROM skills ORDER BY 1, 2')).toEqual([
      { employee: '101', code: 'C-KT71-00', level: 4 },
      { employee: '101', code: 'C-MOA0-00', level: 2 },
      { employee: '102', code: 'C-MOA0-01', level: 3 },
    ]);
    // La zona no pasa de una línea a otra.
    expect(all(t.db, 'SELECT zone FROM operations ORDER BY position')).toEqual([
      { zone: '' },
      { zone: '' },
      { zone: '7.1' },
    ]);
  });

  it('toma de intranet el PG, la criticidad, los cursos y solo lo que falta en la general', async () => {
    await expect(importWorkbook(t.db, await intranetBook())).rejects.toThrow('Importa primero');
    await importWorkbook(t.db, await generalBook());
    for (let i = 0; i < 2; i++) await importWorkbook(t.db, await intranetBook());
    expect(one(t.db, "SELECT pg, category FROM operations WHERE code = 'C-MOA0-01'")).toEqual({
      pg: 'PG CTT_2',
      category: 'B',
    });
    expect(
      all(t.db, "SELECT code, level, source FROM skills WHERE employee = '101' ORDER BY code"),
    ).toEqual([
      { code: 'C-KT71-00', level: 4, source: 'matriz' },
      { code: 'C-LDUR-00', level: 3, source: 'intranet' },
      { code: 'C-MOA0-00', level: 2, source: 'matriz' },
    ]);
    expect(one(t.db, "SELECT category FROM operations WHERE code = 'C-MOA0-00'")).toEqual({
      category: 'A',
    });
    expect(all(t.db, 'SELECT employee, course, date FROM courses')).toEqual([
      { employee: '103', course: 'SOLDADURA', date: '2026-01-05' },
    ]);
  });

  it('interpreta fechas y porcentajes del historial', () => {
    expect(parseDate('10/28/2026 2:07:00 PM')).toBe('2026-10-28T14:07:00');
    expect(parseDate('10/7/2026 12:05:00 AM')).toBe('2026-10-07T00:05:00');
    expect(parseDate('2026-02-30')).toBeNull();
    expect(['25%', '100%', 0.75, 1, '30%', ''].map(parsePercent)).toEqual([1, 4, 3, 4, null, null]);
  });

  it('rechaza archivos desconocidos sin tocar la BD', async () => {
    await expect(importWorkbook(t.db, Buffer.from('hola'))).rejects.toThrow('no es un Excel');
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('x').addRow(['a']);
    await expect(importWorkbook(t.db, await save(wb))).rejects.toThrow('no reconocido');
  });

  it('migra cursos y objetivos de la versión 1 y omite nóminas inválidas', () => {
    const data = {
      '7': {
        n: 'SOL, EVA',
        c: [{ curso: 'X', fecha: null }],
        o: [{ descripcion: 'Meta', fecha: '2026-12-31', meta: 'Prepara' }],
      },
      None: { n: 'Empleado #None' },
    };
    expect(importLegacy(t.db, data)).toMatchObject({ Personas: 1, 'Objetivos agregados': 1 });
    expect(importLegacy(t.db, data)).toMatchObject({ 'Objetivos agregados': 0 });
  });
});

describe('API', () => {
  beforeEach(async () => {
    await importWorkbook(t.db, await generalBook());
    await importWorkbook(t.db, await intranetBook());
  });

  it('exige sesión y respeta los roles', async () => {
    const { agent, csrf } = await loginAs(t, 'consulta');
    const post = (path: string, body: object) =>
      agent.post(path).set('x-csrf-token', csrf).send(body);
    await post('/api/matrix', {}).expect(200);
    await post('/api/certifications', {}).expect(403);
    await agent.put('/api/people/101').set('x-csrf-token', csrf).send({}).expect(403);
    await post('/api/admin/import', {}).expect(403);
    await post('/api/auth/logout', {}).expect(204);
    await agent.get('/api/filters').expect(401);
    await agent.get('/api/people/101').expect(401);
    await post('/api/certifications/query', {}).expect(401);
  });

  it('filtra la matriz y muestra solo las operaciones con datos', async () => {
    const { agent, csrf } = await loginAs(t, 'consulta');
    const matrix = async (body: object) =>
      (await agent.post('/api/matrix').set('x-csrf-token', csrf).send(body).expect(200)).body;
    const byName = await matrix({ employee: 'lopez pena' });
    expect(byName.items).toEqual([
      {
        id: '101',
        name: 'PEÑA LÓPEZ, ANA',
        levels: { 'C-KT71-00': 4, 'C-LDUR-00': 3, 'C-MOA0-00': 2 },
      },
    ]);
    const byPg = await matrix({ pg: 'PG CTT_2', line: 'Linea A0' });
    expect(byPg.total).toBe(2);
    expect(byPg.columns.map((c: { code: string }) => c.code)).toEqual([
      'C-MOA0-00',
      'C-MOA0-01',
      'C-LDUR-00',
    ]);
    expect((await matrix({ motive: 'Nuevo' })).total).toBe(0);
  });

  it('resume cada persona una vez por línea y una vez en el total', async () => {
    const s = await importWorkbook(
      t.db,
      await historyBook([
        [1, 101, 'ANA', 'LINEA A0', 'Armar', 'Nuevo', '25%', 1.5, '10/1/2026 8:00:00 AM'],
        [2, 101, 'ANA', 'LINEA A0', 'Sellar', 'Nuevo', '75%', 2, '10/2/2026 8:00:00 AM'],
        [3, 101, 'ANA', 'LINEA A1', '', '', 0.5, '', '10/3/2026 8:00:00 AM'],
        [4, 102, 'LUIS', 'LINEA A0', '', '', '100%', '', new Date('2026-10-04T09:30:00Z')],
        [1_000_000, 102, 'LUIS', 'LINEA A0', '', '', '100%', '', '10/4/2026'],
        ['Total', 'Total', '', '', '', '', '75%', '', ''],
      ]),
    );
    expect(s.counts.Agregadas).toBe(4);
    expect(s.errorRows).toHaveLength(1);
    const { agent, csrf } = await loginAs(t, 'consulta');
    const post = async (path: string, body: object) =>
      (await agent.post(path).set('x-csrf-token', csrf).send(body).expect(200)).body;
    const summary = (body: object) => post('/api/certifications/summary', body);
    expect(await summary({})).toEqual({
      lines: [
        { line: 'Linea A0', l1: 0, l2: 0, l3: 1, l4: 1, people: 2 },
        { line: 'LINEA A1', l1: 0, l2: 1, l3: 0, l4: 0, people: 1 },
      ],
      people: 2, // las líneas suman 3
    });
    expect((await summary({ to: '2026-10-01' })).lines).toEqual([
      { line: 'Linea A0', l1: 1, l2: 0, l3: 0, l4: 0, people: 1 },
    ]);
    const list = await post('/api/certifications/query', { pg: 'PG CTT_2', sort: 'date' });
    expect(list.items.map((c: { id: number }) => c.id)).toEqual([4, 2, 1]);
    expect(list.hours).toBe(3.5);
    const byMotive = await post('/api/matrix', { motive: 'Nuevo' });
    expect(byMotive.items).toEqual([
      { id: '101', name: 'PEÑA LÓPEZ, ANA', levels: { 'C-MOA0-00': 2 } },
    ]);
  });

  it('registra certificaciones, actualiza la matriz y la reimportación no lo pisa', async () => {
    const { agent, csrf } = await loginAs(t, 'supervisor');
    const certify = (body: object) =>
      agent
        .post('/api/certifications')
        .set('x-csrf-token', csrf)
        .send({ employee: '101', code: 'C-MOA0-00', motive: 'Nuevo', hours: 2, ...body });
    const res = await certify({ level: 4, completedAt: '2026-11-02T10:00' }).expect(201);
    expect(res.body.id).toBe(1_000_000);
    // Una captura atrasada queda en el historial, pero no baja el nivel vigente.
    await certify({ level: 1, completedAt: '2026-11-01T10:00' }).expect(201);
    await certify({ level: 1, completedAt: '2026-02-30T10:00' }).expect(400);
    await certify({ employee: '999', level: 1, completedAt: '2026-11-01T10:00' }).expect(404);
    await certify({ code: 'C-X-1', level: 1, completedAt: '2026-11-01T10:00' }).expect(404);

    await importWorkbook(t.db, await generalBook(1));
    expect(
      one(t.db, "SELECT level FROM skills WHERE employee = '101' AND code = 'C-MOA0-00'"),
    ).toEqual({ level: 4 });
  });

  it('rechaza fechas imposibles, futuras o muy antiguas y caracteres de control', async () => {
    const { agent, csrf } = await loginAs(t, 'supervisor');
    const certify = (body: object) =>
      agent
        .post('/api/certifications')
        .set('x-csrf-token', csrf)
        .send({
          employee: '101',
          code: 'C-MOA0-00',
          level: 2,
          motive: 'Nuevo',
          hours: 1,
          completedAt: '2026-11-01T10:00',
          ...body,
        });
    await certify({ completedAt: '2099-01-01T10:00' }).expect(400);
    await certify({ completedAt: '1999-12-31T10:00' }).expect(400);
    await certify({ motive: 'a\u0000b' }).expect(400);
    await certify({ motive: '   ' }).expect(400);
    await certify({ employee: '000101' }).expect(201);
  });

  it('encuentra a la persona aunque la nómina lleve ceros a la izquierda', async () => {
    const { agent, csrf } = await loginAs(t, 'consulta');
    await agent.get('/api/people/0101').expect(200);
    const res = await agent
      .post('/api/matrix')
      .set('x-csrf-token', csrf)
      .send({ employee: '0101' })
      .expect(200);
    expect(res.body.total).toBe(1);
  });

  it('edita el perfil: lo quitado no regresa y lo que no cambió sigue al Excel', async () => {
    const { agent, csrf } = await loginAs(t, 'supervisor');
    const put = (skills: object[]) =>
      agent
        .put('/api/people/101')
        .set('x-csrf-token', csrf)
        .send({
          area: 'A0',
          skills,
          courses: [{ course: '5S', date: '' }],
          objectives: [{ description: 'Certificarse' }],
        });
    await put([{ code: 'C-NO-1', level: 1 }]).expect(400);
    const res = await put([{ code: 'C-MOA0-00', level: 2 }]).expect(200);
    expect(res.body.skills).toHaveLength(1);
    expect(res.body.courses).toEqual([{ course: '5S', date: '' }]);

    await importWorkbook(t.db, await generalBook(3));
    const person = (await agent.get('/api/people/101').expect(200)).body;
    expect(person.skills.map((s: { code: string; level: number }) => [s.code, s.level])).toEqual([
      ['C-MOA0-00', 3],
    ]);
    const log = all<{ detail_json: string | null }>(t.db, 'SELECT detail_json FROM audit_log');
    expect(JSON.stringify(log)).not.toContain('PEÑA');
  });
});
