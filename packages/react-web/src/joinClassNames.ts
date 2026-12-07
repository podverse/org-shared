export function joinClassNames(...names: Array<string | false | undefined>): string {
  const present: string[] = [];
  for (const name of names) {
    if (name !== undefined && name !== false && name !== '') {
      present.push(name);
    }
  }
  return present.join(' ');
}
