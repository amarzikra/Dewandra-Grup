export function decodeBase64Float32(encoded) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Float32Array(bytes.buffer);
}

export function decodeEmbeddingIndex(payload) {
  if (!payload || !Array.isArray(payload.items)) return [];
  return payload.items.map((item) => ({
    productId: item.productId,
    vectors: item.vectors.map(decodeBase64Float32),
  }));
}
