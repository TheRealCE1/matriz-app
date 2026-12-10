# Matrices

Aplicación interna de ZF El Salto con dos matrices, cada una en su propio apartado:

- **Matriz de Habilidades**: habilidades y certificaciones del personal operativo.
- **Matriz de Competencias**: cursos de RH (antes en el Power BI "CT-ESL-HR Matrix of Competences"):
  Indirectos, Directos, Auditores internos, CSR y adicional, y Plan anual de capacitación.

Usa la misma estructura que `certicadosRH` y `portalRH`.

|          |                                                                       |
| -------- | --------------------------------------------------------------------- |
| Frontend | React 19, Vite, TanStack Query, TypeScript                            |
| Backend  | Node.js ≥ 22.18 (ejecuta TypeScript sin compilar), Fastify 5, Zod     |
| Datos    | SQLite (`node:sqlite`) en `backend/data/matriz.db`                    |
| Acceso   | Usuarios con contraseña (argon2id), sesión en cookie, CSRF y bitácora |

## Estructura

```
backend/
  migrations/            Esquema SQL
  scripts/               import, create-user, backup, migrate
  src/modules/           auth, users, audit, people, matrix, certifications, import
  test/                  Pruebas (datos ficticios)
frontend/src/            api, components, hooks, lib, pages
shared/                  Contrato de la API (Zod) y utilidades comunes
deploy/nginx.conf        Ejemplo de publicación
data-source/             Archivos de entrada. Datos personales: git lo ignora
```

## Puesta en marcha

```bash
npm install
cp backend/.env.example backend/.env      # y ajusta los valores (en desarrollo ya existe uno)
npm run import -- "data-source/Matriz de Habilidades Operativas.xlsx"
npm run import -- "data-source/MATRICES EN INTRANET CC.xlsm"
npm run import -- "data-source/competencias/HR_PowerBI_Matriz de Competencias Indirectos.xlsx"
# … igual con Directos, Auditor Interno de Procesos, Matriz de clientes y Plan Anual 2026
npm run create-user -- --role admin       # pide usuario y contraseña temporal
npm run dev                               # http://localhost:5174 (API en el PORT de backend/.env)
```

Producción: `npm run build` y después `npm start` o `pm2 start ecosystem.config.cjs`. En el servidor
eslv00010 queda en **http://10.239.16.85:3013**: `ecosystem.config.cjs` fija `HOST`, `PORT` y
`COOKIE_SECURE=false` (tienen prioridad sobre `backend/.env`). En otra PC pon `HOST=0.0.0.0` en su `.env`;
ahí la cámara para leer QR no funciona porque el navegador la exige con HTTPS. Un solo
proceso sirve la API y el frontend.

Otros comandos: `npm run check` (lint, formato, tipos, pruebas y build) y `npm run backup`.

## Pantallas

- **Matriz**: una tarjeta por persona con el reparto de sus niveles y sus operaciones
  agrupadas por línea (se despliegan al dar clic). Filtros: línea, PG, operación, motivo y código de
  empleado, además de las tarjetas de PG.
- **Certificaciones**: los mismos filtros más el periodo, con resumen, avance por línea y
  actividad en tarjetas.
- **Registrar certificación**: agrega el registro al historial y actualiza la matriz, salvo que ya
  exista una certificación posterior de esa operación.
- **Buscar personas**: por nómina, nombre o QR. El perfil muestra habilidades, cursos, objetivos y el
  QR de la credencial. Los QR `…?emp=` de la versión 1 se pueden leer con el escáner de esta pantalla.
- **Importar**: Smart Factory y RH. **Bitácora y Usuarios**: solo Smart Factory.

| Rol                   | Buscar personas | Matriz, líneas, certificaciones, editar perfiles, importar | Bitácora, usuarios |
| --------------------- | :-------------: | :--------------------------------------------------------: | :----------------: |
| Usuario (`consulta`)  |        ✓        |                                                            |                    |
| RH (`supervisor`)     |        ✓        |                             ✓                              |                    |
| Smart Factory (admin) |        ✓        |                             ✓                              |         ✓          |

## Reglas de los datos

- **Niveles**: 1 = 25% (Opera), 2 = 50% (Hábil), 3 = 75% (Prepara), 4 = 100% (Enseña). Cualquier
  otro valor del Excel no se importa y se reporta con su celda.
- **PG**: depende de la pestaña "PG …" que agrupa cada línea en el libro de intranet. No se usa la
  fila 1 de la matriz general porque está desactualizada.
- **Zona**: es la fila 5 de la matriz general. La mayoría de las líneas no tiene.
- **Criticidad**: es el color del encabezado en el libro de intranet. Rojo es crítica, verde es básica
  y cualquier otro es media.
- **Línea y categoría**: cada persona cuenta una vez por línea, con su certificación más reciente
  dentro del filtro.
- **Total por línea**: el total general cuenta personas distintas, así que puede ser menor que la
  suma de las líneas.
- **Folios**: los del historial importado se conservan (menores a 1 000 000). Los nuevos empiezan en
  1 000 000, para que nunca choquen.

## Importación

Se hace desde la pantalla o con `npm run import`. El tipo de archivo se reconoce por su contenido.

1. **Matriz de Habilidades Operativas.xlsx**: personas, operaciones y niveles. Va primero.
2. **MATRICES EN INTRANET CC.xlsm**: PG, criticidad, cursos y las operaciones que faltan en la matriz
   general. No se ejecutan las macros.
3. **Historial de certificaciones (.xlsx)**: una fila por certificación en la primera hoja.

| Columna               | Obligatoria | Ejemplo                                  |
| --------------------- | :---------: | ---------------------------------------- |
| `ID CERTIFICACION`    |      ✓      | `33024`                                  |
| `CÓDIGO`              |      ✓      | `12345`                                  |
| `NOMBRE COMPLETO`     |      ✓      | `APELLIDOS, NOMBRE`                      |
| `LINEA`               |      ✓      | `LINEA A0`                               |
| `CERTIFICACION`       |      ✓      | `25%`, `50%`, `75%` o `100%`             |
| `REALIZADA`           |      ✓      | fecha de Excel o `10/28/2026 2:07:00 PM` |
| `OPERACION`           |             | igual que en el catálogo                 |
| `MOTIVO`              |             |                                          |
| `HRS CERTIFICACIONES` |             | `1.5`                                    |

Sin `OPERACION` y `MOTIVO`, esos filtros no encuentran los registros importados. El historial no
modifica los niveles de la matriz.

Cada archivo se importa completo o no se importa nada. Reimportarlo no duplica registros: reemplaza
los niveles que cargó ese mismo archivo y **conserva los capturados en la app**. El área, el puesto
y el turno sí se toman del Excel. Un curso borrado en la app regresa si sigue en el libro de
intranet.

`npm run import -- data-source/employees.json` migra una sola vez los cursos y objetivos de la
versión 1. No migra sus niveles, porque la matriz general es más reciente.

## Seguridad

- Todas las rutas de datos piden sesión, y el servidor valida el rol en cada petición.
- Las búsquedas van por POST, así que los nombres no quedan en URLs ni en logs. La bitácora solo
  guarda nóminas y no se puede editar ni borrar.
- `.env`, `data-source/` y `backend/data/` contienen secretos o datos personales y git los ignora.
- En producción usa HTTPS con `COOKIE_SECURE=true`. La cámara del escáner también requiere HTTPS.
