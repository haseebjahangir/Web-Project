import { ZodError } from 'zod';

// validate({ body: schema, query: schema, params: schema })
// Parsed values go to req.valid; anything not in the schema is dropped.
export function validate(schemas) {
  return (req, _res, next) => {
    req.valid = req.valid || {};
    for (const key of ['body', 'query', 'params']) {
      if (schemas[key]) req.valid[key] = schemas[key].parse(req[key] ?? {});
    }
    next();
  };
}

// { field: 'first message for that field' }, the shape the forms show next to inputs.
export function zodDetails(err) {
  if (!(err instanceof ZodError)) return undefined;
  const fields = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || 'form';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
