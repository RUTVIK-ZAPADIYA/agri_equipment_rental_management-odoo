// Style sheets mean nothing to jsdom.
module.exports = { process: () => ({ code: 'module.exports = {};' }) };
