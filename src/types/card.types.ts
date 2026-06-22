export interface LearningCardProps {
  id: string;
  title: string;
  excerpt: string;
  coverImage: string;
  date: string;
  slug: string;
  author?: string;
  tags?: string[];
  category?: string;
  featured?: boolean;
  /** Optional estimated read time in minutes */
  readTime?: number;
}
