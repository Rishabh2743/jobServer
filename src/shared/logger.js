const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export function createLogger(level = 'info') {
  const threshold = LEVELS[level] ?? LEVELS.info;

  const log = (name) => (message, fields = {}) => {
    if (LEVELS[name] < threshold) return;
    const entry = { time: new Date().toISOString(), level: name, message, ...fields };
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  };

  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}