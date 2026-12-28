// Before anything of Recall's is read: its embeddings are at the voice server, where one model is called that.
process.env.RECALL_EMBEDDINGS ||= process.env.VOICE ?? "";
export {};
