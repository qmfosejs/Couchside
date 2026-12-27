'use strict';
// How Couchside names itself to the free services it asks. Wikimedia wants the app, its version and a place to reach its maker; without that, only a handful of questions are allowed.
module.exports = `Couchside/${require('../../package.json').version} (https://github.com/qmfosejs/couchside; personal desktop media app)`;
