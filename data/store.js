const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createSeedData } = require('./seed');

class JsonStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.writeQueue = Promise.resolve();
  }

  async initialize() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      await fs.access(this.filePath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const seed = await createSeedData();
      await this.write(seed);
    }
  }

  async read() {
    return JSON.parse(await fs.readFile(this.filePath, 'utf8'));
  }

  update(changeData) {
    const operation = this.writeQueue.then(async () => {
      const data = await this.read();
      const result = await changeData(data);
      await this.write(data);
      return result;
    });
    this.writeQueue = operation.catch(() => {});
    return operation;
  }

  async write(data) {
    const tempPath = `${this.filePath}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      await fs.rename(tempPath, this.filePath);
    } catch (error) {
      await fs.unlink(tempPath).catch((cleanupError) => {
        if (cleanupError.code !== 'ENOENT') throw cleanupError;
      });
      throw error;
    }
  }
}

function createStore(filePath) {
  return new JsonStore(filePath);
}

module.exports = { createStore };
