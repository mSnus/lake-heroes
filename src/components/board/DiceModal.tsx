import React from 'react';
import { DiceWidget } from './DiceWidget';

const DiceModal: React.FC<React.ComponentProps<typeof DiceWidget>> = (props) => <DiceWidget {...props} />;

export default DiceModal;
