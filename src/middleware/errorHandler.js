const { fail } = require('../utils/response');

function notFound(req, res) {
  return fail(res, 404, 'Endpoint tidak ditemukan');
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return fail(res, 400, 'Format JSON tidak valid');
  }
  console.error(err);
  return fail(res, 500, 'Terjadi kesalahan pada server');
}

module.exports = { notFound, errorHandler };
