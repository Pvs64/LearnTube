import type { TranscriptParagraph } from "@learntube/shared";

export interface LanguageEvalSample {
  id: string;
  category:
    | "programming"
    | "dbms"
    | "mathematics"
    | "general_education"
    | "technical_terminology"
    | "multi_speaker";
  sourceLanguage: string;
  paragraphs: TranscriptParagraph[];
  expectedTerms: string[];
  referenceEnglish: string[];
  referenceHinglish: string[];
}

export const LANGUAGE_EVAL_DATASET: readonly LanguageEvalSample[] = [
  {
    id: "eval-programming-recursion",
    category: "programming",
    sourceLanguage: "hinglish",
    paragraphs: [
      {
        index: 0,
        startSeconds: 0,
        endSeconds: 18,
        text: "Aaj hum Binary Search aur recursion tree ka time complexity O(log n) samjhenge.",
        segmentIndices: [0]
      }
    ],
    expectedTerms: ["O(log n)"],
    referenceEnglish: [
      "Today we will understand Binary Search and the O(log n) time complexity of its recursion tree."
    ],
    referenceHinglish: [
      "Aaj hum Binary Search aur recursion tree ki O(log n) time complexity ko detail mein samjhenge."
    ]
  },
  {
    id: "eval-dbms-normalization",
    category: "dbms",
    sourceLanguage: "en",
    paragraphs: [
      {
        index: 0,
        startSeconds: 20,
        endSeconds: 45,
        text: "In DBMS, 2NF removes partial dependency while 3NF eliminates transitive dependency in SQL tables.",
        segmentIndices: [1]
      }
    ],
    expectedTerms: ["DBMS", "2NF", "3NF", "SQL"],
    referenceEnglish: [
      "In DBMS, 2NF eliminates partial dependencies whereas 3NF removes transitive dependencies from SQL tables."
    ],
    referenceHinglish: [
      "DBMS mein 2NF partial dependency ko remove karta hai jabki 3NF SQL tables se transitive dependency ko hatata hai."
    ]
  },
  {
    id: "eval-math-linear-algebra",
    category: "mathematics",
    sourceLanguage: "en",
    paragraphs: [
      {
        index: 0,
        startSeconds: 50,
        endSeconds: 75,
        text: "An Eigenvalue lambda satisfies det(A - lambda*I) = 0 for a square matrix A in PCA.",
        segmentIndices: [2]
      }
    ],
    expectedTerms: ["PCA"],
    referenceEnglish: [
      "For a square matrix A in PCA, an eigenvalue lambda satisfies det(A - lambda*I) = 0."
    ],
    referenceHinglish: [
      "PCA mein ek square matrix A ke liye eigenvalue lambda det(A - lambda*I) = 0 ko satisfy karta hai."
    ]
  },
  {
    id: "eval-general-education",
    category: "general_education",
    sourceLanguage: "hinglish",
    paragraphs: [
      {
        index: 0,
        startSeconds: 80,
        endSeconds: 105,
        text: "Active recall aur spaced repetition se long-term memory retention kaafi improve hota hai.",
        segmentIndices: [3]
      }
    ],
    expectedTerms: [],
    referenceEnglish: [
      "Active recall and spaced repetition significantly improve long-term memory retention."
    ],
    referenceHinglish: [
      "Active recall aur spaced repetition ki madad se long-term memory retention kaafi behtar hota hai."
    ]
  },
  {
    id: "eval-technical-terminology",
    category: "technical_terminology",
    sourceLanguage: "en",
    paragraphs: [
      {
        index: 0,
        startSeconds: 110,
        endSeconds: 140,
        text: "Our REST API verifies JWT tokens over HTTPS and routes RAG queries to an LLM.",
        segmentIndices: [4]
      }
    ],
    expectedTerms: ["REST", "API", "JWT", "HTTPS", "RAG", "LLM"],
    referenceEnglish: [
      "Our REST API validates JWT tokens over HTTPS and routes RAG queries to an LLM."
    ],
    referenceHinglish: [
      "Hamara REST API HTTPS ke upar JWT tokens verify karta hai aur RAG queries ko LLM tak route karta hai."
    ]
  },
  {
    id: "eval-multi-speaker",
    category: "multi_speaker",
    sourceLanguage: "en",
    paragraphs: [
      {
        index: 0,
        startSeconds: 150,
        endSeconds: 170,
        text: "Speaker 1: How does ACID guarantee reliability? Speaker 2: Atomicity and Durability protect SQL transactions.",
        segmentIndices: [5]
      }
    ],
    expectedTerms: ["ACID", "SQL"],
    referenceEnglish: [
      "Speaker 1: How does ACID ensure reliability? Speaker 2: Atomicity and Durability protect SQL transactions."
    ],
    referenceHinglish: [
      "Speaker 1: ACID reliability kaise guarantee karta hai? Speaker 2: Atomicity aur Durability SQL transactions ko protect karte hain."
    ]
  }
];
