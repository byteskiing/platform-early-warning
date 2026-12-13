import type { TwinSceneProps } from '@designer-common/federation/twinSceneContract';
import type { TwinSceneProps as LocalProps } from '../contracts/twin-embed.contract';
import TwinScene from '../screens/coal-to-olefins/components/TwinScene';

// Check the isolated standalone build's types against the host at the MF2 boundary.
type Compatible = [TwinSceneProps, LocalProps] extends [LocalProps, TwinSceneProps] ? typeof TwinScene : never;
export { twinSceneContract } from '@designer-common/federation/twinSceneContract';
export default TwinScene satisfies Compatible;
