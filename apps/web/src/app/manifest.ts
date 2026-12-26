import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tool School — Technical Playbooks & AI Tutor',
    short_name: 'Tool School',
    description:
      'Project-based engineering playbooks with hands-on labs, human creator review, verifiable PDF credentials, and course-scoped hybrid RAG tutoring.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafafa',
    theme_color: '#4f46e5',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml'
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png'
      }
    ],
    shortcuts: [
      {
        name: 'Course Catalog',
        short_name: 'Courses',
        url: '/courses'
      },
      {
        name: 'My Learning',
        short_name: 'Learn',
        url: '/learn'
      },
      {
        name: 'Billing Portal',
        short_name: 'Billing',
        url: '/billing'
      }
    ]
  };
}
