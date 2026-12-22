function failure(code, params) {
  const error = new Error(code);
  error.code = code;
  error.params = params || {};
  return error;
}

module.exports = {
  failure: failure
};
