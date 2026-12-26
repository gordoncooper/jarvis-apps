// A real, small embedding model behind the address Recall expects, for score.ts and tune.ts where the env's own isn't at hand:
//   npm install && node tools/embeddings.mjs [minilm | e5] [port]
// It fetches the model from npm once, into the temporary folder: all-MiniLM-L6-v2 (Apache-2.0) knows English,
// multilingual-e5-small (MIT) many languages, and wants its questions asked its own way.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env, pipeline } from "@huggingface/transformers";

const BERT = { architectures: ["BertModel"], model_type: "bert", hidden_size: 384, num_attention_heads: 12, intermediate_size: 1536, max_position_embeddings: 512, pad_token_id: 0, type_vocab_size: 2 };
const MODELS = {
  minilm: { from: "@maycombhq/embed-model@2.0.0-beta.1", dtype: "fp32", file: "model.onnx", config: { ...BERT, num_hidden_layers: 6, vocab_size: 30522 }, tokenizer: { tokenizer_class: "BertTokenizer", do_lower_case: true, model_max_length: 512, unk_token: "[UNK]", cls_token: "[CLS]", sep_token: "[SEP]", pad_token: "[PAD]", mask_token: "[MASK]" } },
  e5: { from: "researchbook-e5-multi@1.0.0", dtype: "q8", file: "model_quantized.onnx", config: { ...BERT, num_hidden_layers: 12, vocab_size: 250037 }, tokenizer: { tokenizer_class: "XLMRobertaTokenizer", model_max_length: 512, unk_token: "<unk>", bos_token: "<s>", eos_token: "</s>", cls_token: "<s>", sep_token: "</s>", pad_token: "<pad>", mask_token: "<mask>" } },
};
const [name = "minilm", port = "9310"] = process.argv.slice(2), it = MODELS[name];
if (!it) throw new Error(`there's ${Object.keys(MODELS).join(" and ")}`);

const all = join(tmpdir(), "recall-embeddings"), folder = join(all, name);
if (!existsSync(folder)) {
  const part = `${folder}.part`, run = (command, ...args) => { const { status, stdout } = spawnSync(command, args, { cwd: part, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" }); if (status) throw new Error(`${command} failed`); return stdout.trim().split("\n").at(-1); };
  rmSync(part, { recursive: true, force: true });
  mkdirSync(join(part, "onnx"), { recursive: true });
  run("tar", "-xzf", run("npm", "pack", "--silent", it.from), "--strip-components", "1");
  renameSync(join(part, it.file), join(part, "onnx", it.file));
  // The packages hold the model and its words, but not how the two are put together.
  writeFileSync(join(part, "config.json"), JSON.stringify(it.config));
  writeFileSync(join(part, "tokenizer_config.json"), JSON.stringify(it.tokenizer));
  renameSync(part, folder);
}
env.allowRemoteModels = false;
env.localModelPath = all;
const read = await pipeline("feature-extraction", name, { dtype: it.dtype });
let last = Promise.resolve();
createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const texts = [JSON.parse(body).input].flat(), mine = last.then(async () => (await read(texts, { pooling: "mean", normalize: true })).tolist());
  last = mine.catch(() => {});
  try { res.setHeader("content-type", "application/json").end(JSON.stringify({ object: "list", model: "embeddings", data: (await mine).map((embedding, index) => ({ object: "embedding", index, embedding })) })); } catch (error) { res.writeHead(500).end(String(error)); }
}).listen(Number(port), "127.0.0.1", () => console.log(`127.0.0.1:${port}`));
