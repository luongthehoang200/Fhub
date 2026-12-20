// An error that is safe to show to the client: a status, a stable code and a message.
export default class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    if (fields) this.fields = fields;
  }
}
