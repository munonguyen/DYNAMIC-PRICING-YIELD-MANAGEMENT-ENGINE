import React from 'react';
import { MonteCarloAndRoleCenterSection } from './MonteCarloAndRoleCenterSection';

type GovernancePageProps = React.ComponentProps<typeof MonteCarloAndRoleCenterSection>;

export const GovernancePage: React.FC<GovernancePageProps> = (props) => (
  <div className="pt-14 sm:pt-16">
    <MonteCarloAndRoleCenterSection {...props} />
  </div>
);

