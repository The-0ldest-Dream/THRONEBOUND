import brand from '../../../resources/brand.png';

/** The application icon, drawn from the same artwork as the window, installer and tray icons. */
export function BrandMark({ size = 36 }: { size?: number }): React.ReactElement {
  return <img className="brandmark" src={brand} width={size} height={size} alt="" draggable={false} />;
}
