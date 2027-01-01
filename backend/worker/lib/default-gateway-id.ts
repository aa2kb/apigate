/** The original team hostname and legacy apex paths always use this gateway. */
export function defaultGatewayId(teamId: string): string {
  return `gw_${teamId.slice(3)}`;
}
