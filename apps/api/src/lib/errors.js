// Errors that carry an HTTP status and a stable code the UI can react to.
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code, message, details) => new AppError(400, code, message, details);
// 422 with field messages, the shape forms use: { field: 'message' }
export const invalid = (details, message = 'Some details need fixing.') => new AppError(422, 'VALIDATION', message, details);
export const unauthorized = (message = 'Log in to continue.') => new AppError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'You do not have permission to do that.') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Item') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (code, message, details) => new AppError(409, code, message, details);
export const gone = (code, message) => new AppError(410, code, message);
