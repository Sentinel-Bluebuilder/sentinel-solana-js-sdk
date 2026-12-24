/** A configuration that cannot work. The message names the field and the rule. */
export class InvalidConfigError extends Error {
  override readonly name = 'InvalidConfigError';

  constructor(detail: string, options?: ErrorOptions) {
    super(`invalid configuration: ${detail}`, options);
  }
}

/** Refuses a name that is not known, which in plain JavaScript would take a limit away without a word. */
export function checkNames(config: object, known: object): void {
  const unknown = Object.keys(config).find((name) => !Object.hasOwn(known, name));
  if (unknown !== undefined) throw new InvalidConfigError(`${unknown} is not known`);
}
