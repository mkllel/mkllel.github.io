import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import ProjectImage, { type OpenProjectImage } from './ProjectImage';

// 관리자 미리보기는 비공개 이미지를 blob 주소로 보여 주므로 기본 허용 목록에 blob만 더한다.
// eslint-disable-next-line react-refresh/only-export-components
export const imageUrlTransform = (url: string) => url.startsWith('blob:') ? url : defaultUrlTransform(url);

export default function ProjectMarkdown({ children, onImageOpen }: { children: string; onImageOpen?: OpenProjectImage }) {
  return (
    <div className="project-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={imageUrlTransform} components={{
        img: ({ src, alt }) => <ProjectImage src={src} alt={alt || '프로젝트 설명 이미지'} loading="lazy" decoding="async" onOpen={src ? onImageOpen : undefined} />,
        a: ({ node, children, ...props }) => onImageOpen && node?.children.some(child => child.type === 'element' && child.tagName === 'img')
          ? <span>{children}</span>
          : <a {...props}>{children}</a>,
        table: ({ children }) => <div className="project-markdown__table" tabIndex={0} role="region" aria-label="프로젝트 표"><table>{children}</table></div>,
      }}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
