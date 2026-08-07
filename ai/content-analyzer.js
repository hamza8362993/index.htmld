import { normalize, tokenize, termFrequency } from './nlp-engine.js';

/**
 * ContentAnalyzer — lets the local AI "read and understand" everything
 * stored in the virtual filesystem: keyword extraction, extractive
 * summarization (sentence scoring, no generative model needed), basic
 * statistics, and simple heuristic classification of file purpose.
 */
export class ContentAnalyzer {
  /** Extracts the top-N most significant keywords using term-frequency weighting. */
  extractKeywords(text, topN = 8) {
    const tokens = normalize(text);
    if (!tokens.length) return [];
    const tf = termFrequency(tokens);
    return [...tf.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, topN)
      .map(([term, score]) => ({ term, score: Number(score.toFixed(4)) }));
  }

  /**
   * Extractive summarizer: splits text into sentences, scores each sentence
   * by the sum of its significant-word frequencies (classic TextRank-lite /
   * Luhn approach), and returns the top-scoring sentences in original order.
   */
  summarize(text, sentenceCount = 3) {
    const sentences = (text.match(/[^.!?\n]+[.!?]?/g) || [text]).map((s) => s.trim()).filter(Boolean);
    if (sentences.length <= sentenceCount) return sentences.join(' ').trim();

    const globalTf = termFrequency(normalize(text));
    const scored = sentences.map((sentence, index) => {
      const words = normalize(sentence);
      const score = words.reduce((sum, w) => sum + (globalTf.get(w) || 0), 0) / Math.max(1, words.length);
      return { sentence, index, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, sentenceCount)
      .sort((a, b) => a.index - b.index)
      .map((s) => s.sentence)
      .join(' ');
  }

  stats(text) {
    const words = tokenize(text);
    const sentences = (text.match(/[.!?]+/g) || []).length || 1;
    const chars = text.length;
    return {
      characters: chars,
      words: words.length,
      sentences,
      avgWordsPerSentence: Number((words.length / sentences).toFixed(1)),
      readingTimeMinutes: Number((words.length / 200).toFixed(1)),
    };
  }

  /** Heuristically classifies a file's likely purpose from its name, mime and content. */
  classify(node, content = '') {
    const name = node.name.toLowerCase();
    if (node.type === 'folder') return 'dossier';
    if (/\.(js|ts|py|java|c|cpp|rs|go|rb|php|html|css|json)$/.test(name)) return 'code';
    if (/\.(png|jpg|jpeg|gif|svg|webp|bmp)$/.test(name)) return 'image';
    if (/\.(md|txt|doc|docx|pdf)$/.test(name)) return 'document';
    if (/config|settings|\.env/.test(name)) return 'configuration';
    if (content && /^\s*[{[]/.test(content)) return 'donnees-structurees';
    return 'fichier';
  }

  /** Finds the most frequent, salient tags across a whole set of file contents (for auto-tagging / search facets). */
  buildCorpusKeywords(documents, topN = 20) {
    const freq = new Map();
    for (const doc of documents) {
      for (const { term, score } of this.extractKeywords(doc, 5)) {
        freq.set(term, (freq.get(term) || 0) + score);
      }
    }
    return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN).map(([term, score]) => ({ term, score }));
  }
}

export const contentAnalyzer = new ContentAnalyzer();
