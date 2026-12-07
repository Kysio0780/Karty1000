$r = Invoke-WebRequest 'https://kysio0780.github.io/Karty1000/'
$bytes = $r.Content
$sha = [System.BitConverter]::ToString((New-Object System.Security.Cryptography.SHA256Managed).ComputeHash($bytes)).Replace('-','')
$sha