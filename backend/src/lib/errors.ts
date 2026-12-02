/** Error de negocio con código HTTP; el manejador central lo convierte en respuesta JSON. */
export class HttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const notFound = (what: string) =>
  new HttpError(404, `${what} no encontrado(a)`, 'NOT_FOUND');
