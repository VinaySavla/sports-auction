export function isTeamInviteUrl(value: string | undefined): value is string {
  if (!value || value.length > 2048 || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  const url = URL.parse(value);
  return !!url?.hostname && !url.username && !url.password;
}
