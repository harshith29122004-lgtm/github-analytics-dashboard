export interface Repository {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  updatedAt: string;
  htmlUrl: string;
  isPrivate: boolean;
}
export interface DashboardData {
  profile: {
    login: string; name: string | null; avatarUrl: string; bio: string | null;
    followers: number; following: number; publicRepos: number; htmlUrl: string;
  };
  summary: { publicRepos: number; followers: number; following: number; starsOnPage: number; forksOnPage: number };
  repos: Repository[];
  charts: {
    languageBreakdown: { language: string; count: number }[];
    activityTrend: { month: string; updated: number }[];
  };
  pagination: { page: number; perPage: number; totalPages: number | null; hasNextPage: boolean };
  fetchedAt: string;
}