export interface UserProfile {
  id: string
  displayName: string
}

export type UserId = string

export interface Organization {
  id: string
  profile: UserProfile
}

export enum ProfileKind {
  Admin = "admin",
  Member = "member",
}
