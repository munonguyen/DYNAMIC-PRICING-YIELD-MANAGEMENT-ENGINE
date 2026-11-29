import React from 'react';
import { MarketplaceExplorerSection } from '@web/roles/user/components/MarketplaceExplorerSection';

type CourtsPageProps = React.ComponentProps<typeof MarketplaceExplorerSection>;

export const CourtsPage: React.FC<CourtsPageProps> = (props) => (
  <div className="pt-14 sm:pt-16">
    <MarketplaceExplorerSection {...props} />
  </div>
);

