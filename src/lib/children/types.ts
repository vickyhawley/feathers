export type Child = {
  /** Position in the list, ordered by the release each name first appeared in. */
  index: number;
  englishName: string;
  arabicName: string;
  age: number;
  /** YYYY-MM-DD, or empty when the source has no date. */
  dateOfBirth: string;
  sex: 'm' | 'f';
  release: number;
};

/** Compact wire format: 22,000 objects with repeated keys would triple the payload. */
export type ChildTuple = [
  englishName: string,
  arabicName: string,
  age: number,
  dateOfBirth: string,
  sex: 'm' | 'f',
  release: number,
];

export type ReleaseCount = {
  release: number;
  added: number;
  cumulative: number;
};

export type ChildrenPayload = {
  children: ChildTuple[];
};
