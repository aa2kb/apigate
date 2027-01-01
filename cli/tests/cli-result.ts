/** Capture a single invocation so later commands cannot change the output being checked. */
export class CliResult {
  readonly code: number;
  readonly out: string;
  readonly err: string;

  constructor(code: number, out: string, err: string) {
    this.code = code;
    this.out = out;
    this.err = err;
  }

  json(): unknown {
    return JSON.parse(this.out);
  }

  read<Reply>(shape: { parse: (value: unknown) => Reply }): Reply {
    return shape.parse(this.json());
  }
}
