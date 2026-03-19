def parse_xml_config(xml_string):
    """Parse simple XML configuration string without external libraries"""
    config = {}
    xml_string = xml_string.strip()
    
    root_start = xml_string.find('<')
    root_end = xml_string.find('>', root_start)
    
    if root_start == -1 or root_end == -1:
        raise ValueError("Invalid XML: No root element found")
    
    root_tag = xml_string[root_start + 1:root_end].split()[0]
    
    closing_root = f"</{root_tag}>"
    root_close_pos = xml_string.rfind(closing_root)
    
    if root_close_pos == -1:
        raise ValueError(f"Invalid XML: No closing tag </{root_tag}> found")
    
    content = xml_string[root_end + 1:root_close_pos]
    
    i = 0
    while i < len(content):
        start = content.find('<', i)
        if start == -1:
            break
            
        end = content.find('>', start)
        if end == -1:
            break
        
        tag = content[start + 1:end]
        
        if tag.startswith('/'):
            i = end + 1
            continue
        
        closing_tag = f"</{tag}>"
        close_pos = content.find(closing_tag, end)
        
        if close_pos == -1:
            raise ValueError(f"Invalid XML: No closing tag </{tag}> for element <{tag}>")
        
        text = content[end + 1:close_pos]
        config[tag] = text
        
        i = close_pos + len(closing_tag)
    
    return config
