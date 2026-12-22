function failure(code, params) {
  const error = new Error(code);
  error.code = code;
  error.params = params || {};
  return error;
}

function describe(error) {
  const message = String(error && error.message ? error.message : error);
  return error && error.stack ? message + '\n' + error.stack : message;
}

module.exports = {
  describe: describe,
  failure: failure
};
