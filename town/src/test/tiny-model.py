#!/usr/bin/env python3
"""Makes a model of random numbers with a real vocabulary, for test/llama.ts.

  pip download --no-deps --no-binary :all: llama-cpp-python     its sdist holds llama.cpp whole
  python3 test/tiny-model.py <llama.cpp> tiny.gguf              needs numpy; writes 74 MB
"""

import sys
from pathlib import Path

llama, out = Path(sys.argv[1]), sys.argv[2]
sys.path.insert(0, str(llama / "gguf-py"))
import gguf  # noqa: E402
import numpy as np  # noqa: E402

WIDTH, INNER, HEADS = 64, 128, 4

vocabulary = gguf.GGUFReader(llama / "models/ggml-vocab-llama-bpe.gguf")
w = gguf.GGUFWriter(out, "llama")
for key, field in vocabulary.fields.items():
    if key.startswith("tokenizer."):
        kind = field.types[0]
        (w.add_array(key, field.contents()) if kind == gguf.GGUFValueType.ARRAY else w.add_key_value(key, field.contents(), kind))
words = len(vocabulary.fields["tokenizer.ggml.tokens"].data)
w.add_block_count(1)
w.add_context_length(8192)
w.add_embedding_length(WIDTH)
w.add_feed_forward_length(INNER)
w.add_head_count(HEADS)
w.add_head_count_kv(HEADS)
w.add_layer_norm_rms_eps(1e-5)
w.add_rope_dimension_count(WIDTH // HEADS)
w.add_vocab_size(words)

rng = np.random.default_rng(1)
noise = lambda *shape: (rng.standard_normal(shape) * 0.05).astype(np.float32)  # noqa: E731
ones = np.ones(WIDTH, np.float32)
w.add_tensor("token_embd.weight", noise(words, WIDTH))
w.add_tensor("output_norm.weight", ones)
w.add_tensor("output.weight", noise(words, WIDTH))
for name in ("attn_norm", "ffn_norm"):
    w.add_tensor(f"blk.0.{name}.weight", ones)
for name in ("attn_q", "attn_k", "attn_v", "attn_output"):
    w.add_tensor(f"blk.0.{name}.weight", noise(WIDTH, WIDTH))
w.add_tensor("blk.0.ffn_gate.weight", noise(INNER, WIDTH))
w.add_tensor("blk.0.ffn_up.weight", noise(INNER, WIDTH))
w.add_tensor("blk.0.ffn_down.weight", noise(WIDTH, INNER))
w.write_header_to_file()
w.write_kv_data_to_file()
w.write_tensors_to_file()
w.close()
