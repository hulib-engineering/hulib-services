export interface MailData<T = never> {
  to: string;
  data: T;
}

export interface WeeklyStoryDigestMail {
  to: string;
  fullName: string;
  locale?: string;
  unsubscribeUrl: string;
  stories: Array<{
    id: number;
    title: string;
    likes: number;
    comments: number;
    shares: number;
  }>;
}

export interface NewStoriesMail {
  to: string;
  fullName: string;
  locale?: string;
  unsubscribeUrl: string;
  stories: Array<{ id: number; title: string }>;
}
