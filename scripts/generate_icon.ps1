Add-Type -AssemblyName System.Drawing

$size = 512
$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

$g.Clear([System.Drawing.Color]::Transparent)

# Outer rounded rectangle
$radius = 96
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc(16, 16, $radius, $radius, 180, 90)
$path.AddArc(496 - $radius, 16, $radius, $radius, 270, 90)
$path.AddArc(496 - $radius, 496 - $radius, $radius, $radius, 0, 90)
$path.AddArc(16, 496 - $radius, $radius, $radius, 90, 90)
$path.CloseFigure()

$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point 16, 16),
    (New-Object System.Drawing.Point 496, 496),
    [System.Drawing.Color]::FromArgb(255, 15, 23, 42),
    [System.Drawing.Color]::FromArgb(255, 30, 58, 138)
)
$g.FillPath($brush, $path)

$borderPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(120, 96, 165, 250)), 6
$g.DrawPath($borderPen, $path)

$orbitPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(240, 56, 189, 248)), 14
$g.DrawEllipse($orbitPen, 90, 150, 332, 212)

$planetBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Point 176, 176),
    (New-Object System.Drawing.Point 336, 336),
    [System.Drawing.Color]::FromArgb(255, 37, 99, 235),
    [System.Drawing.Color]::FromArgb(255, 79, 70, 229)
)
$g.FillEllipse($planetBrush, 176, 176, 160, 160)

$font = New-Object System.Drawing.Font("Arial", 80, [System.Drawing.FontStyle]::Bold)
$textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
$stringFormat = New-Object System.Drawing.StringFormat
$stringFormat.Alignment = [System.Drawing.StringAlignment]::Center
$stringFormat.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString("CO", $font, $textBrush, (New-Object System.Drawing.RectangleF 160, 180, 192, 160), $stringFormat)

$starBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 250, 204, 21))
$g.FillEllipse($starBrush, 390, 210, 36, 36)

$bmp.Save("D:\SchoolOrbit\public\icon.png", [System.Drawing.Imaging.ImageFormat]::Png)
Write-Output "512x512 icon.png created successfully."

$g.Dispose()
$bmp.Dispose()
