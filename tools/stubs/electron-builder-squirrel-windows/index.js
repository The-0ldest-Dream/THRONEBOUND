'use strict';
// electron-builder only loads this package when a "squirrel" Windows target is requested.
// Thronebound does not use that target, so ask for it clearly instead of failing obscurely.
class SquirrelWindowsTarget {
  constructor() {
    throw new Error(
      'The Squirrel.Windows target is disabled in this project (see tools/stubs). ' +
        'Use the nsis or portable target, or remove the override in package.json to re-enable Squirrel.',
    );
  }
}
module.exports = { default: SquirrelWindowsTarget };
