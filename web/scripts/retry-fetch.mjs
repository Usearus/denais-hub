// Retries dropped connections.
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await realFetch(...args);
    } catch (error) {
      if (error.cause?.code !== "ECONNRESET" || attempt === 8) throw error;
    }
  }
};
