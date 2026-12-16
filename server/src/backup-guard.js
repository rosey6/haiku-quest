'use strict';

// Une action sensible attend sa copie de sécurité lorsqu'une base persistante est utilisée.
function withBackup(backup, persistent, action) {
  if (persistent) {
    try {
      if (!backup()) return { error: 'backup_failed' };
    } catch (e) {
      return { error: 'backup_failed' };
    }
  }
  try {
    return action();
  } catch (e) {
    return { error: 'save_failed' };
  }
}

module.exports = { withBackup };
