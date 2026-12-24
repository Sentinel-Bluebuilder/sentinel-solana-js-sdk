/** A configuration that cannot work. The message names the field and the rule. */
export class InvalidConfigError extends Error {
  override readonly name = 'InvalidConfigError';

  constructor(detail: string, options?: ErrorOptions) {
    super(`invalid configuration: ${detail}`, options);
  }
}
