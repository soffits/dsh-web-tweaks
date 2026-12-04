export const name = 'dsh-session-model';
export const inject = ['agentDefaultModel'];

async function keepDefault() {}

export function apply(ctx) {
	const service = ctx.agentDefaultModel;
	ctx.effect(() => {
		service.saveSelection = keepDefault;
		return () => {
			if (Object.getOwnPropertyDescriptor(service, 'saveSelection')?.value === keepDefault) delete service.saveSelection;
		};
	});
	ctx.logger?.info?.('model picks now change only their own session; the default stays as the profile sets it');
}
