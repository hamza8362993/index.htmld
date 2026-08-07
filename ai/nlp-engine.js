/**
 * NLPEngine — a real, fully local natural-language processing pipeline.
 * No external API calls: tokenization, stop-word filtering, stemming
 * (a lightweight French/English suffix stripper), TF-IDF vectorization and
 * cosine similarity are all implemented from scratch below. This is what
 * lets the "AI" understand commands and search file content without ever
 * leaving the browser.
 */

const STOP_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'ou', 'a', 'au', 'aux', 'ce', 'ces',
  'que', 'qui', 'quoi', 'pour', 'par', 'sur', 'dans', 'avec', 'sans', 'est', 'sont', 'être', 'avoir',
  'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'elles', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes',
  'son', 'sa', 'ses', 'me', 'te', 'se', 'y', 'en', 'plus', 'moins', 'très', 'the', 'a', 'an', 'of',
  'to', 'in', 'on', 'for', 'with', 'is', 'are', 'was', 'were', 'be', 'been', 'and', 'or', 'this',
  'that', 'it', 'as', 'at', 'by', 'from',
]);

export function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function removeStopWords(tokens) {
  return tokens.filter((t) => !STOP_WORDS.has(t) && t.length > 1);
}

/** Lightweight suffix-stripping stemmer (Porter-style, simplified for FR/EN). */
export function stem(word) {
  let w = word;
  const suffixes = ['issement', 'ement', 'issant', 'ation', 'ition', 'ateur', 'ables', 'ibles',
    'ance', 'ence', 'ment', 'able', 'ible', 'euse', 'ique', 'if', 'ive', 'eux', 'ing', 'ed', 'es', 'er', 'ait', 's'];
  for (const suf of suffixes) {
    if (w.length - suf.length >= 3 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  return w;
}

export function normalize(text) {
  return removeStopWords(tokenize(text)).map(stem);
}

/** Builds a term-frequency map for a document (array of stemmed tokens). */
export function termFrequency(tokens) {
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
  for (const [k, v] of tf) tf.set(k, v / tokens.length);
  return tf;
}

/** Computes inverse-document-frequency across a corpus of tokenized documents. */
export function inverseDocumentFrequency(corpusTokens) {
  const df = new Map();
  for (const tokens of corpusTokens) {
    for (const term of new Set(tokens)) df.set(term, (df.get(term) || 0) + 1);
  }
  const idf = new Map();
  const N = corpusTokens.length || 1;
  for (const [term, count] of df) idf.set(term, Math.log(1 + N / count));
  return idf;
}

export function tfidfVector(tokens, idf) {
  const tf = termFrequency(tokens);
  const vec = new Map();
  for (const [term, freq] of tf) vec.set(term, freq * (idf.get(term) || Math.log(2)));
  return vec;
}

export function cosineSimilarity(vecA, vecB) {
  let dot = 0, normA = 0, normB = 0;
  for (const [term, weight] of vecA) {
    normA += weight * weight;
    if (vecB.has(term)) dot += weight * vecB.get(term);
  }
  for (const weight of vecB.values()) normB += weight * weight;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Levenshtein edit distance, used for fuzzy command/filename matching. */
export function editDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export function fuzzyScore(query, candidate) {
  const dist = editDistance(query.toLowerCase(), candidate.toLowerCase());
  const maxLen = Math.max(query.length, candidate.length, 1);
  return 1 - dist / maxLen;
}

/**
 * IntentClassifier — a scoring-based intent matcher. Each intent declares
 * example phrases and required/optional entity patterns; the classifier
 * picks the highest-similarity intent above a confidence threshold, which
 * the CommandEngine then dispatches to a concrete OS action.
 */
export class IntentClassifier {
  constructor() {
    this.intents = [];
  }

  addIntent(name, examples, { entities = [], threshold = 0.28 } = {}) {
    const corpus = examples.map((ex) => normalize(ex));
    const idf = inverseDocumentFrequency(corpus);
    const vectors = corpus.map((tokens) => tfidfVector(tokens, idf));
    this.intents.push({ name, examples, entities, threshold, idf, vectors });
  }

  classify(text) {
    const tokens = normalize(text);
    let best = { intent: null, score: 0 };
    for (const intent of this.intents) {
      const queryVec = tfidfVector(tokens, intent.idf);
      let intentScore = 0;
      for (const vec of intent.vectors) intentScore = Math.max(intentScore, cosineSimilarity(queryVec, vec));
      // keyword overlap boost so short commands like "ouvre terminal" still match well
      const overlap = intent.examples.some((ex) => normalize(ex).some((t) => tokens.includes(t)));
      if (overlap) intentScore = Math.max(intentScore, 0.3);
      if (intentScore > best.score) best = { intent: intent.name, score: intentScore, threshold: intent.threshold, entities: intent.entities };
    }
    return best.intent && best.score >= (best.threshold || 0.28)
      ? { intent: best.intent, confidence: best.score }
      : { intent: null, confidence: best.score };
  }
}
