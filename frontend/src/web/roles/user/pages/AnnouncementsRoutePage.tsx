import React from 'react';
import { AnnouncementsPage } from '@web/roles/user/components/AnnouncementsPage';

type AnnouncementsRoutePageProps = React.ComponentProps<typeof AnnouncementsPage>;

export const AnnouncementsRoutePage: React.FC<AnnouncementsRoutePageProps> = (props) => (
  <div className="pt-16 sm:pt-20">
    <AnnouncementsPage {...props} />
  </div>
);

